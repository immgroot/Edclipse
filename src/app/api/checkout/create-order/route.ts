import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import {
  requireActiveUser,
  getUserCourseEntitlementStatus,
} from "@/lib/auth-server";
import { detectPricingRegionFromHeaders } from "@/lib/geoip";
import {
  currencyToPricingRegion,
  formatMoney,
  getFxPricingConfig,
  isValidCheckoutCurrency,
  normalizeCheckoutCurrency,
  normalizePricingRegion,
  regionToDefaultCurrency,
  resolveAuthoritativeItemPrice,
  SupportedCurrency,
} from "@/lib/payments/regional";
import { createOrder } from "@/lib/payments/order-service-5-0";
import { OrderPurpose } from "@/lib/payments/types-5-0";
import { getEligibleBankAccountsForCurrency } from "@/lib/payments/bank-config";
import {
  computeSettlementFxQuote,
  evaluatePaymentMethodsCatalog,
} from "@/lib/payments/availability";
import { getUserWalletBalance } from "@/lib/wallet";

export const dynamic = "force-dynamic";

/**
 * POST /api/checkout/create-order
 *
 * Creates or retrieves a server-authoritative pending commercial Order.
 * Enforces:
 * - Server-trusted regional default currency (PK -> PKR, IN -> INR, US/GLOBAL -> USD)
 * - Explicit user currency selection (`body.currency`: USD | PKR | INR)
 * - Strict currency-matched bank transfer availability (never offering PKR bank transfer on a USD order)
 * - Safe order superseding when switching currency on an AWAITING_PAYMENT order while protecting UNDER_REVIEW attempts
 */
export async function POST(req: Request) {
  try {
    const { user, error } = await requireActiveUser();
    if (error || !user) {
      const status = error === "ACCOUNT_PENDING" ? 403 : 401;
      return NextResponse.json({ error: error || "Unauthorized" }, { status });
    }

    const body = await req.json().catch(() => ({}));
    const purpose: OrderPurpose = body.purpose;

    if (!purpose || !["COURSE_PURCHASE", "SUBSCRIPTION_PURCHASE", "WALLET_TOP_UP"].includes(purpose)) {
      return NextResponse.json(
        { error: "Invalid order purpose specified.", code: "INVALID_PURPOSE" },
        { status: 400 }
      );
    }

    // Fetch fresh user profile with pricing region
    const userProfile = await prisma.user.findUnique({
      where: { id: user.id },
      select: { pricingRegion: true, walletCurrency: true, detectedRegistrationCountry: true },
    });
    const headerGeo = detectPricingRegionFromHeaders(req);
    const userRegion =
      userProfile?.pricingRegion && userProfile.pricingRegion !== "GLOBAL"
        ? normalizePricingRegion(userProfile.pricingRegion)
        : userProfile?.detectedRegistrationCountry === "PK"
        ? "PK"
        : userProfile?.detectedRegistrationCountry === "IN"
        ? "IN"
        : headerGeo.pricingRegion;

    const defaultCurrency: SupportedCurrency = regionToDefaultCurrency(userRegion);

    // Hard Security Boundary: Block client currency or region overrides
    if (
      body.currency !== undefined &&
      body.currency !== null &&
      String(body.currency).trim().toUpperCase() !== defaultCurrency
    ) {
      return NextResponse.json(
        {
          error: `Client currency override forbidden. Your catalog pricing currency is locked to ${defaultCurrency} based on your verified region (${userRegion}).`,
          code: "CLIENT_CURRENCY_OVERRIDE_FORBIDDEN",
        },
        { status: 400 }
      );
    }

    if (
      body.pricingRegion !== undefined &&
      body.pricingRegion !== null &&
      normalizePricingRegion(String(body.pricingRegion)) !== userRegion
    ) {
      return NextResponse.json(
        {
          error: `Client pricing region override forbidden. Your account pricing region is locked to ${userRegion}.`,
          code: "CLIENT_CURRENCY_OVERRIDE_FORBIDDEN",
        },
        { status: 400 }
      );
    }

    const selectedCurrency: SupportedCurrency = defaultCurrency;
    const targetPricingRegion = userRegion;

    let courseId: string | undefined;
    let tierId: string | undefined;
    let offerId: string | undefined;
    let productTitleSnapshot: string | undefined;
    let amountMinor = 0;
    let currency: string = selectedCurrency;
    const pricingRegion = targetPricingRegion;
    let regionalRuleSnapshot: string | undefined;
    let manualPricePKRMinor: number | null = null;
    let manualPriceINRMinor: number | null = null;
    let settlementAmountMinor: number | null = null;
    let settlementCurrency: string | null = selectedCurrency;
    let fxRateMicros: number | null = null;
    let fxRateSource: string | null = null;
    let fxRoundingMode: string | null = null;
    let quoteExpiresAt: Date | null = null;

    const now = new Date();

    // ------------------------------------------------------------------------
    // 1. COURSE PURCHASE ELIGIBILITY & PRICING
    // ------------------------------------------------------------------------
    if (purpose === "COURSE_PURCHASE") {
      const targetCourseIdentifier = body.courseId || body.courseSlug;
      if (!targetCourseIdentifier) {
        return NextResponse.json(
          { error: "Course ID or slug is required for course purchases.", code: "MISSING_COURSE" },
          { status: 400 }
        );
      }

      const course = await prisma.course.findFirst({
        where: {
          OR: [{ id: targetCourseIdentifier }, { slug: targetCourseIdentifier }],
        },
      });

      if (!course || course.status?.toUpperCase() !== "PUBLISHED") {
        return NextResponse.json(
          { error: "Course not found or is not currently available for purchase.", code: "COURSE_NOT_AVAILABLE" },
          { status: 404 }
        );
      }

      courseId = course.id;
      productTitleSnapshot = course.title;
      manualPricePKRMinor = course.pricePKRMinor ?? null;
      manualPriceINRMinor = course.priceINRMinor ?? null;

      // Duplicate Entitlement Protection
      const entitlement = await getUserCourseEntitlementStatus(user.id, course.id);
      if (entitlement.hasActiveAccess) {
        return NextResponse.json(
          {
            error: entitlement.message || "You already have active access to this course.",
            code: "DUPLICATE_ENTITLEMENT_BLOCKED",
            status: entitlement.status,
          },
          { status: 400 }
        );
      }

      // Authoritative Price Resolution for selectedCurrency (respects MANUAL vs AUTO_FX mode)
      let priceRes;
      try {
        priceRes = await resolveAuthoritativeItemPrice({
          pricingRegion: targetPricingRegion,
          selectedCurrency,
          basePriceMinor: course.priceMinor,
          baseCurrency: course.currency || "USD",
          pricePKRMinor: course.pricePKRMinor,
          priceINRMinor: course.priceINRMinor,
          strictFx: true,
        });
      } catch (fxErr: any) {
        const msg = fxErr.message || "Currency conversion rate unavailable.";
        const match = msg.match(/^(FX_[A-Z_]+):/);
        const code = match ? match[1] : msg.startsWith("FX_RATE_STALE") ? "FX_RATE_STALE" : "FX_RATE_MISSING";
        return NextResponse.json({ error: msg, code }, { status: 400 });
      }

      if (priceRes.effectivePriceMinor <= 0) {
        return NextResponse.json(
          { error: "This course is free. Please enroll using the free enrollment option.", code: "FREE_COURSE" },
          { status: 400 }
        );
      }

      amountMinor = priceRes.effectivePriceMinor;
      currency = priceRes.effectiveCurrency;
      settlementAmountMinor = priceRes.effectivePriceMinor;
      settlementCurrency = priceRes.effectiveCurrency;
      fxRateMicros = priceRes.fxRateMicrosUsed ?? null;
      fxRateSource = priceRes.source || null;
      fxRoundingMode = priceRes.pricingMode;
      regionalRuleSnapshot = priceRes.fxQuoteSnapshot || priceRes.ruleApplied;
    }

    // ------------------------------------------------------------------------
    // 2. SUBSCRIPTION PURCHASE ELIGIBILITY & PRICING
    // ------------------------------------------------------------------------
    else if (purpose === "SUBSCRIPTION_PURCHASE") {
      // Strict Anti-Stacking & Early Renewal Policy (DEC-026 & 04_MEMBERSHIP_AND_DURATIONS.md)
      const activeSub = await prisma.subscriptionPeriod.findFirst({
        where: {
          userId: user.id,
          status: "ACTIVE",
          expiresAt: { gt: now },
        },
        orderBy: { expiresAt: "desc" },
      });

      if (activeSub) {
        const isSameTier = Boolean(body.tierId && activeSub.tierId === body.tierId);
        const isSameOffer = Boolean(body.offerId && activeSub.offerId === body.offerId);
        if (!isSameTier && !isSameOffer) {
          return NextResponse.json(
            {
              error: "An active membership subscription already exists for a different plan. Plan switches occur upon expiration.",
              code: "ACTIVE_SUBSCRIPTION_EXISTS",
            },
            { status: 400 }
          );
        }
      }

      if (body.tierId) {
        const tier = await prisma.membershipTier.findUnique({
          where: { id: body.tierId },
        });

        if (!tier || !tier.isActive) {
          return NextResponse.json(
            { error: "Membership plan not found or is currently inactive.", code: "TIER_NOT_AVAILABLE" },
            { status: 404 }
          );
        }

        tierId = tier.id;
        productTitleSnapshot = tier.name;
        manualPricePKRMinor = tier.pricePKRMinor;
        manualPriceINRMinor = tier.priceINRMinor;

        let priceRes;
        try {
          priceRes = await resolveAuthoritativeItemPrice({
            pricingRegion: targetPricingRegion,
            selectedCurrency,
            basePriceMinor: tier.priceMinor,
            baseCurrency: tier.currency || "USD",
            pricePKRMinor: tier.pricePKRMinor,
            priceINRMinor: tier.priceINRMinor,
            strictFx: true,
          });
        } catch (fxErr: any) {
          const msg = fxErr.message || "Currency conversion rate unavailable.";
          const match = msg.match(/^(FX_[A-Z_]+):/);
          const code = match ? match[1] : msg.startsWith("FX_RATE_STALE") ? "FX_RATE_STALE" : "FX_RATE_MISSING";
          return NextResponse.json({ error: msg, code }, { status: 400 });
        }

        amountMinor = priceRes.effectivePriceMinor;
        currency = priceRes.effectiveCurrency;
        settlementAmountMinor = priceRes.effectivePriceMinor;
        settlementCurrency = priceRes.effectiveCurrency;
        fxRateMicros = priceRes.fxRateMicrosUsed ?? null;
        fxRateSource = priceRes.source || null;
        fxRoundingMode = priceRes.pricingMode;
        regionalRuleSnapshot = priceRes.fxQuoteSnapshot || priceRes.ruleApplied;
      } else if (body.offerId) {
        const offer = await prisma.offer.findUnique({
          where: { id: body.offerId },
        });

        if (!offer || offer.status !== "ACTIVE") {
          return NextResponse.json(
            { error: "Promotional offer not found or is inactive.", code: "OFFER_NOT_AVAILABLE" },
            { status: 404 }
          );
        }

        if (offer.startDate && now < offer.startDate) {
          return NextResponse.json(
            { error: "This promotion has not started yet.", code: "OFFER_NOT_STARTED" },
            { status: 400 }
          );
        }
        if (offer.endDate && now > offer.endDate) {
          return NextResponse.json(
            { error: "This promotion has expired.", code: "OFFER_EXPIRED" },
            { status: 400 }
          );
        }

        offerId = offer.id;
        productTitleSnapshot = offer.name;

        let priceRes;
        try {
          priceRes = await resolveAuthoritativeItemPrice({
            pricingRegion: targetPricingRegion,
            selectedCurrency,
            basePriceMinor: offer.priceMinor,
            baseCurrency: offer.currency || "USD",
            strictFx: true,
          });
        } catch (fxErr: any) {
          const msg = fxErr.message || "Currency conversion rate unavailable.";
          const match = msg.match(/^(FX_[A-Z_]+):/);
          const code = match ? match[1] : msg.startsWith("FX_RATE_STALE") ? "FX_RATE_STALE" : "FX_RATE_MISSING";
          return NextResponse.json({ error: msg, code }, { status: 400 });
        }

        amountMinor = priceRes.effectivePriceMinor;
        currency = priceRes.effectiveCurrency;
        settlementAmountMinor = priceRes.effectivePriceMinor;
        settlementCurrency = priceRes.effectiveCurrency;
        fxRateMicros = priceRes.fxRateMicrosUsed ?? null;
        fxRateSource = priceRes.source || null;
        fxRoundingMode = priceRes.pricingMode;
        regionalRuleSnapshot = priceRes.fxQuoteSnapshot || priceRes.ruleApplied;
      } else {
        return NextResponse.json(
          { error: "Either tierId or offerId is required for subscription purchase.", code: "MISSING_TIER_OR_OFFER" },
          { status: 400 }
        );
      }
    }

    // ------------------------------------------------------------------------
    // 3. WALLET TOP UP
    // ------------------------------------------------------------------------
    else if (purpose === "WALLET_TOP_UP") {
      const effectiveWalletCurrency = (
        userProfile?.walletCurrency ||
        (userRegion === "PK" ? "PKR" : userRegion === "IN" ? "INR" : "USD")
      ).toUpperCase();

      const activeTopUpSettlementCurrency: SupportedCurrency = normalizeCheckoutCurrency(
        effectiveWalletCurrency,
        defaultCurrency
      );

      let minMinor = 500;
      let maxMinor = 100000;
      if (effectiveWalletCurrency === "PKR") {
        minMinor = 50000;
        maxMinor = 20000000;
      } else if (effectiveWalletCurrency === "INR") {
        minMinor = 20000;
        maxMinor = 10000000;
      }

      const inputAmountMinor = Number(body.amountMinor);
      if (isNaN(inputAmountMinor) || inputAmountMinor < minMinor || inputAmountMinor > maxMinor) {
        return NextResponse.json(
          {
            error: `Invalid top-up amount. Minimum is ${formatMoney({ amountMinor: minMinor, currency: effectiveWalletCurrency })}, maximum is ${formatMoney({ amountMinor: maxMinor, currency: effectiveWalletCurrency })}.`,
            code: "INVALID_AMOUNT",
          },
          { status: 400 }
        );
      }

      amountMinor = Math.floor(inputAmountMinor);
      currency = effectiveWalletCurrency;
      productTitleSnapshot = "Wallet Top-Up";
      settlementCurrency = activeTopUpSettlementCurrency;
      settlementAmountMinor = amountMinor;

      if (activeTopUpSettlementCurrency !== effectiveWalletCurrency) {
        const fxConfig = await getFxPricingConfig();
        const quoteRes = computeSettlementFxQuote({
          baseAmountMinor: amountMinor,
          baseCurrency: effectiveWalletCurrency,
          settlementCurrency: activeTopUpSettlementCurrency,
          fxConfig,
        });
        if (!quoteRes.valid || !quoteRes.quote) {
          return NextResponse.json(
            {
              error:
                quoteRes.error ||
                `Cannot convert ${effectiveWalletCurrency} wallet top-up into ${activeTopUpSettlementCurrency}.`,
              code: quoteRes.code || "FX_RATE_MISSING",
            },
            { status: 400 }
          );
        }
        settlementAmountMinor = quoteRes.quote.settlementAmountMinor;
        settlementCurrency = quoteRes.quote.settlementCurrency;
        fxRateMicros = quoteRes.quote.fxRateMicros;
        fxRateSource = quoteRes.quote.fxRateSource;
        fxRoundingMode = quoteRes.quote.fxRoundingMode;
        quoteExpiresAt = new Date(quoteRes.quote.quoteExpiresAt);
      }
    }

    const activeOrderSettlementCurrency = (settlementCurrency || currency).toUpperCase();

    // ------------------------------------------------------------------------
    // 4. IDEMPOTENT ORDER LOOKUP & SAFE CURRENCY SWITCHING
    //    NOTE: Never mutates the amount or currency of an existing created order!
    // ------------------------------------------------------------------------
    const existingOrder = await prisma.order.findFirst({
      where: {
        userId: user.id,
        purpose,
        courseId: courseId || null,
        tierId: tierId || null,
        offerId: offerId || null,
        status: { in: ["PENDING", "PROCESSING"] },
        expiresAt: { gt: now },
        ...(purpose === "WALLET_TOP_UP" ? { amountMinor, currency } : {}),
      },
      include: {
        paymentAttempts: {
          orderBy: { attemptNumber: "desc" },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    if (existingOrder) {
      const existingSettleCurr = (
        existingOrder.settlementCurrency || existingOrder.currency
      ).toUpperCase();
      const underReviewAttempt = existingOrder.paymentAttempts.find(
        (a) => a.status === "UNDER_REVIEW"
      );

      if (underReviewAttempt) {
        if (existingSettleCurr !== activeOrderSettlementCurrency) {
          return NextResponse.json(
            {
              error:
                "A payment receipt is already under staff review for this order. Its locked currency and payable amount cannot be changed while under review.",
              code: "ATTEMPT_UNDER_REVIEW",
            },
            { status: 409 }
          );
        }

        const existingEval = await evaluatePaymentMethodsCatalog({
          purpose: existingOrder.purpose as any,
          baseCurrency: existingOrder.currency,
          selectedCurrency: existingSettleCurr,
          baseAmountMinor: existingOrder.amountMinor,
          manualPricePKRMinor,
          manualPriceINRMinor,
        }).catch(() => null);

        const eligibleBanks =
          existingEval?.settlementBankAccounts ||
          (await getEligibleBankAccountsForCurrency(existingSettleCurr).catch(() => []));

        return NextResponse.json({
          success: true,
          order: {
            id: existingOrder.id,
            orderNumber: existingOrder.orderNumber,
            purpose: existingOrder.purpose,
            status: existingOrder.status,
            amountMinor: existingOrder.amountMinor,
            currency: existingOrder.currency,
            settlementAmountMinor:
              existingOrder.settlementAmountMinor ?? existingOrder.amountMinor,
            settlementCurrency: existingSettleCurr,
            formattedPrice: formatMoney({
              amountMinor: existingOrder.settlementAmountMinor ?? existingOrder.amountMinor,
              currency: existingSettleCurr,
            }),
            productTitle: existingOrder.productTitleSnapshot,
            expiresAt: existingOrder.expiresAt,
            activeAttempt: underReviewAttempt,
            methodCatalog: existingEval?.catalog || [],
            eligibleBankAccounts: eligibleBanks.map((b: any) => ({
              id: b.id,
              nickname: b.nickname,
              bankName: b.bankName,
              accountTitle: b.accountTitle,
              accountNumber: b.accountNumber,
              iban: b.iban,
              swiftCode: b.swiftCode,
              raastId: b.raastId,
              routingNumber: b.routingNumber,
              localMethod: b.localMethod,
              currency: b.currency,
              instructions: b.instructions,
              isDefault: b.isDefault,
              subMethod: b.subMethod,
              settlementQuote: b.settlementQuote || null,
            })),
          },
          isExisting: true,
        });
      }

      if (existingSettleCurr === activeOrderSettlementCurrency) {
        const existingEval = await evaluatePaymentMethodsCatalog({
          purpose: existingOrder.purpose as any,
          baseCurrency: existingOrder.currency,
          selectedCurrency: existingSettleCurr,
          baseAmountMinor: existingOrder.amountMinor,
          manualPricePKRMinor,
          manualPriceINRMinor,
        }).catch(() => null);

        const eligibleBanks =
          existingEval?.settlementBankAccounts ||
          (await getEligibleBankAccountsForCurrency(existingSettleCurr).catch(() => []));

        return NextResponse.json({
          success: true,
          order: {
            id: existingOrder.id,
            orderNumber: existingOrder.orderNumber,
            purpose: existingOrder.purpose,
            status: existingOrder.status,
            amountMinor: existingOrder.amountMinor,
            currency: existingOrder.currency,
            settlementAmountMinor:
              existingOrder.settlementAmountMinor ?? existingOrder.amountMinor,
            settlementCurrency: existingSettleCurr,
            formattedPrice: formatMoney({
              amountMinor: existingOrder.settlementAmountMinor ?? existingOrder.amountMinor,
              currency: existingSettleCurr,
            }),
            productTitle: existingOrder.productTitleSnapshot,
            expiresAt: existingOrder.expiresAt,
            activeAttempt: existingOrder.paymentAttempts[0] || null,
            methodCatalog: existingEval?.catalog || [],
            eligibleBankAccounts: eligibleBanks.map((b: any) => ({
              id: b.id,
              nickname: b.nickname,
              bankName: b.bankName,
              accountTitle: b.accountTitle,
              accountNumber: b.accountNumber,
              iban: b.iban,
              swiftCode: b.swiftCode,
              raastId: b.raastId,
              routingNumber: b.routingNumber,
              localMethod: b.localMethod,
              currency: b.currency,
              instructions: b.instructions,
              isDefault: b.isDefault,
              subMethod: b.subMethod,
              settlementQuote: b.settlementQuote || null,
            })),
          },
          isExisting: true,
        });
      } else {
        // Currency was explicitly changed while order is PENDING / AWAITING_PAYMENT (not UNDER_REVIEW):
        // Cancel the previous order & its open attempts without mutating any historical amounts or snapshots.
        await prisma.$transaction(async (tx) => {
          await tx.paymentAttempt.updateMany({
            where: {
              orderId: existingOrder.id,
              status: { in: ["PENDING", "AWAITING_PAYMENT", "PROCESSING"] },
            },
            data: {
              status: "CANCELLED",
              failureCode: "SUPERSEDED_BY_CURRENCY_CHANGE",
              failureReason: `Superseded when student switched checkout currency from ${existingSettleCurr} to ${activeOrderSettlementCurrency}.`,
            },
          });
          await tx.order.update({
            where: { id: existingOrder.id },
            data: {
              status: "CANCELLED",
              notes: `Superseded by currency switch (${existingSettleCurr} -> ${activeOrderSettlementCurrency}).`,
            },
          });
        });
      }
    }

    // ------------------------------------------------------------------------
    // 5. VALIDATE RAIL AVAILABILITY & SINGLE ACTIVE TOP-UP INVARIANTS
    // ------------------------------------------------------------------------
    // Invariant: Exactly ONE active pending wallet top-up request per student across tables
    if (purpose === "WALLET_TOP_UP") {
      const activePendingPayment = await prisma.payment.findFirst({
        where: {
          userId: user.id,
          purpose: "WALLET_TOP_UP",
          status: { in: ["AWAITING_PAYMENT", "SUBMITTED", "UNDER_REVIEW"] },
        },
        orderBy: { createdAt: "desc" },
      });

      const activePendingOrder = await prisma.order.findFirst({
        where: {
          userId: user.id,
          purpose: "WALLET_TOP_UP",
          status: { in: ["PENDING", "PROCESSING"] },
          expiresAt: { gt: now },
        },
        orderBy: { createdAt: "desc" },
      });

      if (activePendingPayment || activePendingOrder) {
        const conflictRef =
          activePendingOrder?.orderNumber || activePendingPayment?.orderNumber || "pending";
        return NextResponse.json(
          {
            error: `You already have an active pending wallet top-up request (${conflictRef}). Please complete, verify, or cancel your existing request.`,
            code: "PENDING_TOPUP_EXISTS",
            orderNumber: conflictRef,
          },
          { status: 409 }
        );
      }
    }

    const userWallet = await getUserWalletBalance(user.id);
    const userWalletCurrency = (userWallet.currency || "USD").toUpperCase();

    // Evaluate Payment 5.3.1 method availability catalog for the authoritative order currency & selected settlement currency
    const catalogEval = await evaluatePaymentMethodsCatalog({
      purpose,
      baseCurrency: currency,
      selectedCurrency: activeOrderSettlementCurrency,
      userWalletCurrency,
      baseAmountMinor: amountMinor,
      manualPricePKRMinor,
      manualPriceINRMinor,
    });

    const hasExternalRails = catalogEval.hasAnyOperationalExternalMethod;

    if (!hasExternalRails) {
      if (purpose === "WALLET_TOP_UP") {
        return NextResponse.json(
          {
            error: `No payment methods are currently operational for ${activeOrderSettlementCurrency} wallet top-ups. Please select another currency or use manual Discord ticket support.`,
            code: "NO_PAYMENT_METHODS_AVAILABLE",
          },
          { status: 400 }
        );
      }

      // For course or subscription: check if user has sufficient wallet balance to pay directly AND wallet method is operational
      const canPayWithWallet =
        catalogEval.legacyMethods.WALLET.available &&
        userWallet.walletBalanceMinor >= amountMinor &&
        (userWallet.walletBalanceMinor === 0 || userWalletCurrency === currency.toUpperCase());

      if (!canPayWithWallet) {
        return NextResponse.json(
          {
            error: `No operational payment methods are currently available for ${activeOrderSettlementCurrency} checkout.`,
            code: "NO_PAYMENT_METHODS_AVAILABLE",
          },
          { status: 400 }
        );
      }
    }

    // ------------------------------------------------------------------------
    // 6. CREATE AUTHORITATIVE ORDER
    // ------------------------------------------------------------------------
    // Order expires in 72 hours (4320 mins) to accommodate manual bank transfer processing
    const order = await createOrder({
      userId: user.id,
      purpose,
      courseId,
      tierId,
      offerId,
      productTitleSnapshot,
      amountMinor,
      currency,
      pricingRegion,
      regionalRuleSnapshot,
      settlementAmountMinor: settlementAmountMinor ?? amountMinor,
      settlementCurrency: activeOrderSettlementCurrency,
      fxRateMicros,
      fxRateSource,
      fxRoundingMode,
      quoteExpiresAt,
      expiresInMinutes: 4320,
    });

    const eligibleBanks = catalogEval.settlementBankAccounts;

    return NextResponse.json({
      success: true,
      order: {
        id: order.id,
        orderNumber: order.orderNumber,
        purpose: order.purpose,
        status: order.status,
        amountMinor: order.amountMinor,
        currency: order.currency,
        settlementAmountMinor: order.settlementAmountMinor ?? order.amountMinor,
        settlementCurrency: order.settlementCurrency ?? order.currency,
        formattedPrice: formatMoney({
          amountMinor: order.settlementAmountMinor ?? order.amountMinor,
          currency: order.settlementCurrency ?? order.currency,
        }),
        productTitle: order.productTitleSnapshot,
        expiresAt: order.expiresAt,
        activeAttempt: null,
        methodCatalog: catalogEval.catalog,
        eligibleBankAccounts: eligibleBanks.map((b: any) => ({
          id: b.id,
          nickname: b.nickname,
          bankName: b.bankName,
          accountTitle: b.accountTitle,
          accountNumber: b.accountNumber,
          iban: b.iban,
          swiftCode: b.swiftCode,
          raastId: b.raastId,
          routingNumber: b.routingNumber,
          localMethod: b.localMethod,
          currency: b.currency,
          instructions: b.instructions,
          isDefault: b.isDefault,
          subMethod: b.subMethod,
          settlementQuote: b.settlementQuote || null,
        })),
      },
      isExisting: false,
    });
  } catch (err: any) {
    console.error("[Checkout] Create order error:", err);
    return NextResponse.json(
      { error: err.message || "Failed to create checkout order.", code: "SERVER_ERROR" },
      { status: 500 }
    );
  }
}

