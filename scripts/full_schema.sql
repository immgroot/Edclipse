-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT,
    "username" TEXT,
    "passwordHash" TEXT,
    "role" TEXT NOT NULL DEFAULT 'STUDENT',
    "name" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "sessionVersion" INTEGER NOT NULL DEFAULT 1,
    "mustChangePassword" BOOLEAN NOT NULL DEFAULT false,
    "lastLoginAt" TIMESTAMP(3),
    "emailVerifiedAt" TIMESTAMP(3),
    "rejectionReason" TEXT,
    "rejectedAt" TIMESTAMP(3),
    "rejectedByAdminId" TEXT,
    "suspensionReason" TEXT,
    "suspendedAt" TIMESTAMP(3),
    "suspendedByAdminId" TEXT,
    "mfaEnabled" BOOLEAN NOT NULL DEFAULT false,
    "mfaSecret" TEXT,
    "mfaPendingSecret" TEXT,
    "mfaType" TEXT,
    "mfaPreferredMethod" TEXT,
    "mfaSecretEncrypted" TEXT,
    "mfaPendingSecretEncrypted" TEXT,
    "totpLastUsedCounter" BIGINT,
    "mfaEmailEnabled" BOOLEAN NOT NULL DEFAULT false,
    "mfaTotpEnabled" BOOLEAN NOT NULL DEFAULT false,
    "mfaRecoveryCodes" TEXT,
    "mfaRecoveryCodesGeneratedAt" TIMESTAMP(3),
    "mfaEnforcementDeadline" TIMESTAMP(3),
    "superAdminClaimedAt" TIMESTAMP(3),
    "ownerClaimTokenHash" TEXT,
    "ownerClaimPendingEmail" TEXT,
    "ownerClaimExpiresAt" TIMESTAMP(3),
    "membershipType" TEXT NOT NULL DEFAULT 'NONE',
    "membershipStartedAt" TIMESTAMP(3),
    "membershipExpiresAt" TIMESTAMP(3),
    "freeCourseAllowance" INTEGER NOT NULL DEFAULT 0,
    "isUnlimitedFreeCourses" BOOLEAN NOT NULL DEFAULT false,
    "trialUsed" BOOLEAN NOT NULL DEFAULT false,
    "trialCourseId" TEXT,
    "trialStartedAt" TIMESTAMP(3),
    "trialExpiresAt" TIMESTAMP(3),
    "trialStatus" TEXT NOT NULL DEFAULT 'ELIGIBLE',
    "trialCourseLimitOverride" INTEGER,
    "trialDurationDaysOverride" INTEGER,
    "trialDurationValueOverride" INTEGER,
    "trialDurationUnitOverride" TEXT,
    "trialDurationValueSnapshot" INTEGER,
    "trialDurationUnitSnapshot" TEXT,
    "trialCourseLimitSnapshot" INTEGER,
    "trialAbuseScore" INTEGER NOT NULL DEFAULT 0,
    "trialAbuseFlags" TEXT,
    "referralCode" TEXT,
    "referredByCode" TEXT,
    "loyaltyPoints" INTEGER NOT NULL DEFAULT 0,
    "pricingRegion" TEXT NOT NULL DEFAULT 'GLOBAL',
    "detectedRegistrationCountry" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "walletBalanceMinor" INTEGER NOT NULL DEFAULT 0,
    "walletCurrency" TEXT NOT NULL DEFAULT 'USD',
    "devicePolicy" TEXT NOT NULL DEFAULT 'SINGLE_DEVICE',
    "staffBranchId" TEXT,
    "staffRoleId" TEXT,
    "staffStatus" TEXT NOT NULL DEFAULT 'ACTIVE',
    "staffRemovalReason" TEXT,
    "staffSuspensionReason" TEXT,
    "isBreakGlassEligible" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Course" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "thumbnailUrl" TEXT,
    "category" TEXT,
    "categoryId" TEXT,
    "tags" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PUBLISHED',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "priceMinor" INTEGER NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "pricePKRMinor" INTEGER,
    "priceINRMinor" INTEGER,
    "salePriceMinor" INTEGER,
    "salePricePKRMinor" INTEGER,
    "salePriceINRMinor" INTEGER,
    "saleStartsAt" TIMESTAMP(3),
    "saleEndsAt" TIMESTAMP(3),
    "accessDurationDays" INTEGER NOT NULL DEFAULT 90,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Course_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Section" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'PUBLISHED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Section_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Lecture" (
    "id" TEXT NOT NULL,
    "sectionId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "videoProvider" TEXT NOT NULL DEFAULT 'bunny',
    "videoUrl" TEXT NOT NULL,
    "videoMetadata" TEXT,
    "bunnyVideoId" TEXT,
    "bunnyLibraryId" TEXT,
    "googleDriveId" TEXT,
    "duration" INTEGER NOT NULL DEFAULT 0,
    "thumbnailUrl" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'PUBLISHED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Lecture_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Progress" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "lectureId" TEXT NOT NULL,
    "currentPosition" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "duration" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "completed" BOOLEAN NOT NULL DEFAULT false,
    "lastWatchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Progress_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Note" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "lectureId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "timestamp" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Note_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Bookmark" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "lectureId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Bookmark_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Attachment" (
    "id" TEXT NOT NULL,
    "lectureId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "fileUrl" TEXT NOT NULL,
    "fileType" TEXT NOT NULL,
    "fileSize" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Attachment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SiteSetting" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "siteName" TEXT NOT NULL DEFAULT 'Edclipse',
    "siteDescription" TEXT NOT NULL DEFAULT 'Premium learning. Within reach.',
    "tagline" TEXT NOT NULL DEFAULT 'Premium learning. Within reach.',
    "defaultPlaybackSpeed" DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    "autoplayNext" BOOLEAN NOT NULL DEFAULT true,
    "videoWatermarkEnabled" BOOLEAN NOT NULL DEFAULT true,
    "discordSupportUrl" TEXT DEFAULT 'https://discord.gg/edclipse',
    "discordInviteUrl" TEXT DEFAULT 'https://discord.gg/edclipse',
    "discordButtonLabel" TEXT NOT NULL DEFAULT 'Join Discord',
    "discordEnabled" BOOLEAN NOT NULL DEFAULT true,
    "supportEnabled" BOOLEAN NOT NULL DEFAULT true,
    "supportDisplayName" TEXT NOT NULL DEFAULT 'Edclipse Support',
    "supportEmail" TEXT DEFAULT 'support@edclipse.com',
    "supportOfflineMessage" TEXT DEFAULT 'Our support team will reply when available.',
    "footerEnabled" BOOLEAN NOT NULL DEFAULT true,
    "copyrightText" TEXT DEFAULT '┬⌐ 2026 Edclipse. All rights reserved.',
    "contactEmail" TEXT DEFAULT 'support@edclipse.com',
    "contactMessage" TEXT,
    "paymentInstructions" TEXT,
    "paymentTicketInstructions" TEXT,
    "trialEnabled" BOOLEAN NOT NULL DEFAULT true,
    "trialDurationValue" INTEGER NOT NULL DEFAULT 3,
    "trialDurationUnit" TEXT NOT NULL DEFAULT 'DAYS',
    "trialDurationDays" INTEGER NOT NULL DEFAULT 3,
    "bankTransferEnabled" BOOLEAN NOT NULL DEFAULT false,
    "bankName" TEXT,
    "bankAccountTitle" TEXT,
    "bankAccountNumber" TEXT,
    "bankIban" TEXT,
    "bankSwiftCode" TEXT,
    "bankRaastId" TEXT,
    "bankCurrency" TEXT,
    "bankCurrencyVerified" BOOLEAN NOT NULL DEFAULT false,
    "pricingMode" TEXT NOT NULL DEFAULT 'MANUAL',
    "fxBaseCurrency" TEXT NOT NULL DEFAULT 'USD',
    "fxRatePKR" DOUBLE PRECISION,
    "fxRateINR" DOUBLE PRECISION,
    "fxRatePKRMicros" INTEGER,
    "fxRateINRMicros" INTEGER,
    "fxProvider" TEXT,
    "fxRatesUpdatedAt" TIMESTAMP(3),
    "fxMaxAgeMinutes" INTEGER NOT NULL DEFAULT 1440,
    "fxRoundingMode" TEXT NOT NULL DEFAULT 'NEAREST_UNIT',
    "fxAutoProviderEnabled" BOOLEAN NOT NULL DEFAULT false,
    "fxAutoProviderUrl" TEXT DEFAULT 'https://open.er-api.com/v6/latest/USD',
    "fxManualOverridePKR" BOOLEAN NOT NULL DEFAULT false,
    "fxManualOverrideINR" BOOLEAN NOT NULL DEFAULT false,
    "fxQuoteDurationMinutes" INTEGER NOT NULL DEFAULT 60,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SiteSetting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FxRateHistory" (
    "id" TEXT NOT NULL,
    "baseCurrency" TEXT NOT NULL DEFAULT 'USD',
    "targetCurrency" TEXT NOT NULL,
    "rate" DOUBLE PRECISION NOT NULL,
    "rateMicros" INTEGER NOT NULL,
    "source" TEXT NOT NULL,
    "adminId" TEXT,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FxRateHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Enrollment" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "enrollmentType" TEXT NOT NULL DEFAULT 'FREE_ALLOWANCE',
    "grantedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3),
    "isUnlimited" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "consumesFreeSlot" BOOLEAN NOT NULL DEFAULT true,
    "isTrialEnrollment" BOOLEAN NOT NULL DEFAULT false,
    "allowanceCost" INTEGER NOT NULL DEFAULT 1,
    "subscriptionPeriodId" TEXT,
    "paymentId" TEXT,
    "grantedByAdminId" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Enrollment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Payment" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "courseId" TEXT,
    "orderNumber" TEXT,
    "offerId" TEXT,
    "tierId" TEXT,
    "offerNameSnapshot" TEXT,
    "regularPriceSnapshot" INTEGER,
    "purchasePriceSnapshot" INTEGER,
    "durationDaysSnapshot" INTEGER,
    "allowanceSnapshot" INTEGER,
    "loyaltyBonusSnapshot" INTEGER,
    "amountMinor" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "pricingRegion" TEXT,
    "regionalRuleSnapshot" TEXT,
    "purpose" TEXT NOT NULL DEFAULT 'COURSE_PURCHASE',
    "status" TEXT NOT NULL DEFAULT 'MANUALLY_VERIFIED',
    "paymentMethod" TEXT NOT NULL DEFAULT 'MANUAL',
    "externalReference" TEXT,
    "notes" TEXT,
    "rejectionReason" TEXT,
    "rejectedAt" TIMESTAMP(3),
    "rejectedByAdminId" TEXT,
    "voidReason" TEXT,
    "voidedAt" TIMESTAMP(3),
    "voidedByAdminId" TEXT,
    "refundedAt" TIMESTAMP(3),
    "refundReason" TEXT,
    "refundedByAdminId" TEXT,
    "refundAmountMinor" INTEGER,
    "verifiedAt" TIMESTAMP(3),
    "verifiedByAdminId" TEXT,
    "canceledAt" TIMESTAMP(3),
    "canceledBy" TEXT,
    "cancellationSource" TEXT,
    "cancellationReason" TEXT,
    "isBinned" BOOLEAN NOT NULL DEFAULT false,
    "binnedAt" TIMESTAMP(3),
    "binnedByAdminId" TEXT,
    "binReason" TEXT,
    "previousStatus" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "walletEraId" TEXT,
    "orderId" TEXT,
    "paymentAttemptId" TEXT,

    CONSTRAINT "Payment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Order" (
    "id" TEXT NOT NULL,
    "orderNumber" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "courseId" TEXT,
    "tierId" TEXT,
    "offerId" TEXT,
    "productTitleSnapshot" TEXT,
    "amountMinor" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "pricingRegion" TEXT,
    "regionalRuleSnapshot" TEXT,
    "settlementAmountMinor" INTEGER,
    "settlementCurrency" TEXT,
    "fxRateMicros" INTEGER,
    "fxRateSource" TEXT,
    "fxRoundingMode" TEXT,
    "quoteExpiresAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "paidAt" TIMESTAMP(3),
    "fulfilledAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "cancellationReason" TEXT,
    "refundedAt" TIMESTAMP(3),
    "refundReason" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Order_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentAttempt" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "attemptNumber" INTEGER NOT NULL DEFAULT 1,
    "method" TEXT NOT NULL,
    "subMethod" TEXT,
    "provider" TEXT NOT NULL,
    "providerPaymentId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "amountMinor" INTEGER NOT NULL,
    "currency" TEXT NOT NULL,
    "baseAmountMinor" INTEGER,
    "baseCurrency" TEXT,
    "settlementAmountMinor" INTEGER,
    "settlementCurrency" TEXT,
    "fxRateMicros" INTEGER,
    "fxRateSource" TEXT,
    "fxRoundingMode" TEXT,
    "paidAmountMinor" INTEGER,
    "paidCurrency" TEXT,
    "providerMetadata" TEXT,
    "quoteExpiresAt" TIMESTAMP(3),
    "failureCode" TEXT,
    "failureReason" TEXT,
    "paidAt" TIMESTAMP(3),
    "receiptUrl" TEXT,
    "receiptKey" TEXT,
    "bankAccountId" TEXT,
    "bankAccountSnapshot" TEXT,
    "settledAmountMinor" INTEGER,
    "settledCurrency" TEXT,
    "settlementReference" TEXT,
    "fundsVerifiedByAdminId" TEXT,
    "fundsVerifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PaymentAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BankAccount" (
    "id" TEXT NOT NULL,
    "nickname" TEXT,
    "bankName" TEXT NOT NULL,
    "accountTitle" TEXT NOT NULL,
    "accountNumber" TEXT,
    "iban" TEXT,
    "swiftCode" TEXT,
    "raastId" TEXT,
    "routingNumber" TEXT,
    "localMethod" TEXT,
    "currency" TEXT NOT NULL DEFAULT 'PKR',
    "instructions" TEXT,
    "currencyVerified" BOOLEAN NOT NULL DEFAULT false,
    "isEnabled" BOOLEAN NOT NULL DEFAULT false,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "isArchived" BOOLEAN NOT NULL DEFAULT false,
    "archivedAt" TIMESTAMP(3),
    "archivedByAdminId" TEXT,
    "displayOrder" INTEGER NOT NULL DEFAULT 0,
    "createdByAdminId" TEXT,
    "updatedByAdminId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BankAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentMethodAvailability" (
    "id" TEXT NOT NULL,
    "methodKey" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "subMethod" TEXT,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "displayName" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'MANUAL_TRANSFER',
    "adminStatus" TEXT NOT NULL DEFAULT 'AVAILABLE',
    "customMessage" TEXT,
    "maintenanceStartsAt" TIMESTAMP(3),
    "maintenanceEndsAt" TIMESTAMP(3),
    "maintenanceTimezone" TEXT DEFAULT 'UTC',
    "starsPriceConfigJson" TEXT,
    "displayOrder" INTEGER NOT NULL DEFAULT 0,
    "updatedByAdminId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PaymentMethodAvailability_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentWebhookEvent" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'RECEIVED',
    "orderId" TEXT,
    "paymentAttemptId" TEXT,
    "sanitizedPayload" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "processedAt" TIMESTAMP(3),
    "failureReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PaymentWebhookEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BunnyWebhookEvent" (
    "id" TEXT NOT NULL,
    "videoGuid" TEXT NOT NULL,
    "videoLibraryId" TEXT NOT NULL,
    "rawStatusCode" INTEGER NOT NULL,
    "statusName" TEXT,
    "payloadHash" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'RECEIVED',
    "processingResult" TEXT,
    "error" TEXT,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMP(3),

    CONSTRAINT "BunnyWebhookEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WalletTransaction" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "amountMinor" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "type" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'COMPLETED',
    "source" TEXT,
    "referenceId" TEXT,
    "paymentId" TEXT,
    "description" TEXT,
    "createdByAdminId" TEXT,
    "walletEraId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WalletTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WalletEra" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "eraNumber" INTEGER NOT NULL DEFAULT 1,
    "region" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "openedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" TIMESTAMP(3),
    "closingBalanceMinor" INTEGER DEFAULT 0,
    "reason" TEXT,
    "adminId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WalletEra_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "userId" TEXT,
    "adminId" TEXT,
    "courseId" TEXT,
    "metadata" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmailVerificationToken" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "usedAt" TIMESTAMP(3),

    CONSTRAINT "EmailVerificationToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AccountAction" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "reason" TEXT,
    "performedByAdminId" TEXT,
    "metadata" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AccountAction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MembershipTier" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "priceMinor" INTEGER NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "pricePKRMinor" INTEGER,
    "priceINRMinor" INTEGER,
    "durationDays" INTEGER NOT NULL DEFAULT 30,
    "courseAllowance" INTEGER NOT NULL DEFAULT 3,
    "renewalAllowance" INTEGER NOT NULL DEFAULT 1,
    "isUnlimited" BOOLEAN NOT NULL DEFAULT false,
    "accessMode" TEXT NOT NULL DEFAULT 'SELECTED_COURSE_RULES',
    "benefits" TEXT NOT NULL DEFAULT '[]',
    "displayOrder" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "isFeatured" BOOLEAN NOT NULL DEFAULT false,
    "badgeText" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MembershipTier_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CourseAccessRule" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "tierId" TEXT,
    "isIncluded" BOOLEAN NOT NULL DEFAULT false,
    "isAllowanceEligible" BOOLEAN NOT NULL DEFAULT false,
    "allowanceCost" INTEGER NOT NULL DEFAULT 1,
    "isPurchasable" BOOLEAN NOT NULL DEFAULT true,
    "priceOverrideMinor" INTEGER,
    "isTrialEligible" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CourseAccessRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Offer" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "internalDescription" TEXT,
    "studentDescription" TEXT,
    "badge" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "durationDays" INTEGER NOT NULL DEFAULT 45,
    "baseAllowance" INTEGER NOT NULL DEFAULT 3,
    "bonusAllowance" INTEGER NOT NULL DEFAULT 0,
    "priceMinor" INTEGER NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "bonusLoyaltyPoints" INTEGER NOT NULL DEFAULT 0,
    "eligibility" TEXT NOT NULL DEFAULT 'EVERYONE',
    "startDate" TIMESTAMP(3),
    "endDate" TIMESTAMP(3),
    "maxRedemptions" INTEGER,
    "perUserLimit" INTEGER NOT NULL DEFAULT 1,
    "redemptionCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Offer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SubscriptionPeriod" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "offerId" TEXT,
    "tierId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "offerNameSnapshot" TEXT NOT NULL,
    "tierNameSnapshot" TEXT,
    "durationDaysSnapshot" INTEGER NOT NULL,
    "baseAllowanceSnapshot" INTEGER NOT NULL,
    "bonusAllowanceSnapshot" INTEGER NOT NULL DEFAULT 0,
    "totalAllowanceSnapshot" INTEGER NOT NULL,
    "priceSnapshot" INTEGER NOT NULL DEFAULT 0,
    "currencySnapshot" TEXT NOT NULL DEFAULT 'USD',
    "source" TEXT NOT NULL DEFAULT 'PURCHASE',
    "paymentId" TEXT,
    "notes" TEXT,
    "refundedAt" TIMESTAMP(3),
    "refundReason" TEXT,
    "refundedByAdminId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SubscriptionPeriod_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LoyaltyTransaction" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "pointsDelta" INTEGER NOT NULL,
    "type" TEXT NOT NULL,
    "source" TEXT,
    "reference" TEXT,
    "description" TEXT,
    "adminActorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LoyaltyTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Referral" (
    "id" TEXT NOT NULL,
    "referrerId" TEXT NOT NULL,
    "referredUserId" TEXT NOT NULL,
    "referralCode" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "rewardIssuedAt" TIMESTAMP(3),
    "paymentId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Referral_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Reward" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "badge" TEXT,
    "icon" TEXT,
    "costPoints" INTEGER NOT NULL DEFAULT 250,
    "rewardType" TEXT NOT NULL DEFAULT 'FREE_SUBSCRIPTION',
    "fulfillmentType" TEXT NOT NULL DEFAULT 'AUTOMATIC',
    "value" INTEGER NOT NULL DEFAULT 45,
    "durationDays" INTEGER NOT NULL DEFAULT 45,
    "courseAllowance" INTEGER NOT NULL DEFAULT 3,
    "instructions" TEXT,
    "displayOrder" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "maxRedemptions" INTEGER,
    "redemptionCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Reward_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RewardRedemption" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "rewardId" TEXT NOT NULL,
    "pointsSpent" INTEGER NOT NULL,
    "rewardNameSnapshot" TEXT NOT NULL,
    "rewardTypeSnapshot" TEXT NOT NULL,
    "fulfillmentType" TEXT NOT NULL DEFAULT 'AUTOMATIC',
    "status" TEXT NOT NULL DEFAULT 'FULFILLED',
    "adminNotes" TEXT,
    "fulfilledAt" TIMESTAMP(3),
    "fulfilledByAdminId" TEXT,
    "subscriptionPeriodId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RewardRedemption_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LoyaltySetting" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "referralProgramEnabled" BOOLEAN NOT NULL DEFAULT true,
    "referralQualificationRule" TEXT NOT NULL DEFAULT 'SUBSCRIPTION_PURCHASE',
    "pointsPerQualifiedReferral" INTEGER NOT NULL DEFAULT 50,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LoyaltySetting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'INFO',
    "link" TEXT,
    "isRead" BOOLEAN NOT NULL DEFAULT false,
    "readAt" TIMESTAMP(3),
    "isPopup" BOOLEAN NOT NULL DEFAULT false,
    "dismissedAt" TIMESTAMP(3),
    "emailProviderId" TEXT,
    "emailStatus" TEXT NOT NULL DEFAULT 'PENDING',
    "emailDeliveredAt" TIMESTAMP(3),
    "emailBouncedAt" TIMESTAMP(3),
    "emailBounceReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmailDeliveryAttempt" (
    "id" TEXT NOT NULL,
    "notificationId" TEXT NOT NULL,
    "attemptNumber" INTEGER NOT NULL DEFAULT 1,
    "providerMessageId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "recipientMasked" TEXT,
    "deliveredAt" TIMESTAMP(3),
    "bouncedAt" TIMESTAMP(3),
    "bounceReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmailDeliveryAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmailWebhookEvent" (
    "id" TEXT NOT NULL,
    "svixId" TEXT NOT NULL,
    "emailProviderId" TEXT,
    "eventType" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PROCESSED',
    "recipientMasked" TEXT,
    "bounceType" TEXT,
    "bounceMessage" TEXT,
    "notificationId" TEXT,
    "attemptId" TEXT,
    "eventCreatedAt" TIMESTAMP(3) NOT NULL,
    "processedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "errorMessage" TEXT,

    CONSTRAINT "EmailWebhookEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FAQ" (
    "id" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "answer" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'GETTING_STARTED',
    "status" TEXT NOT NULL DEFAULT 'PUBLISHED',
    "displayOrder" INTEGER NOT NULL DEFAULT 0,
    "createdByAdminId" TEXT,
    "updatedByAdminId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FAQ_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserSession" (
    "id" TEXT NOT NULL,
    "sessionToken" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "browserFamily" TEXT,
    "osFamily" TEXT,
    "deviceCategory" TEXT,
    "countryCode" TEXT,
    "countryName" TEXT,
    "city" TEXT,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "revokeReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RolePermission" (
    "id" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "permission" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RolePermission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaffPermissionOverride" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "permission" TEXT NOT NULL,
    "effect" TEXT NOT NULL,
    "reason" TEXT,
    "createdByAdminId" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StaffPermissionOverride_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlatformInvitation" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "note" TEXT,
    "invitedByAdminId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "acceptedAt" TIMESTAMP(3),
    "acceptedByUserId" TEXT,
    "branchCode" TEXT,
    "primaryTeamCode" TEXT,
    "revokedAt" TIMESTAMP(3),
    "revokedByAdminId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlatformInvitation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaffBranch" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "ceilingJson" TEXT NOT NULL,
    "adminUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StaffBranch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaffRole" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "branchId" TEXT NOT NULL,
    "hierarchyLevel" INTEGER NOT NULL DEFAULT 100,
    "isSystemRole" BOOLEAN NOT NULL DEFAULT false,
    "isArchived" BOOLEAN NOT NULL DEFAULT false,
    "parentRoleId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StaffRole_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaffTeam" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "branchId" TEXT NOT NULL,
    "teamLeadId" TEXT,
    "isArchived" BOOLEAN NOT NULL DEFAULT false,
    "assignmentStrategy" TEXT NOT NULL DEFAULT 'MANUAL',
    "roundRobinCursor" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StaffTeam_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaffTeamMembership" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StaffTeamMembership_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TemporaryPermissionGrant" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "permission" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "grantorId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "revokedAt" TIMESTAMP(3),
    "revokedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TemporaryPermissionGrant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PermissionRequest" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "permission" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "durationMinutes" INTEGER NOT NULL DEFAULT 120,
    "contextRef" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "reviewedById" TEXT,
    "decisionReason" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PermissionRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaffDelegation" (
    "id" TEXT NOT NULL,
    "delegatorId" TEXT NOT NULL,
    "delegateId" TEXT NOT NULL,
    "scope" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StaffDelegation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BreakGlassSession" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "scope" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "endedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BreakGlassSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SensitiveActionApproval" (
    "id" TEXT NOT NULL,
    "actionType" TEXT NOT NULL,
    "payloadJson" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "requesterId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "approverId" TEXT,
    "decisionReason" TEXT,
    "executedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SensitiveActionApproval_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaffAvailability" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'AVAILABLE',
    "statusNote" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StaffAvailability_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SavedSupportView" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "teamId" TEXT,
    "scope" TEXT NOT NULL DEFAULT 'PERSONAL',
    "name" TEXT NOT NULL,
    "filtersJson" TEXT NOT NULL,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SavedSupportView_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SlaPolicy" (
    "id" TEXT NOT NULL,
    "priority" TEXT NOT NULL,
    "firstResponseMinutes" INTEGER NOT NULL DEFAULT 240,
    "resolutionMinutes" INTEGER NOT NULL DEFAULT 1440,
    "warningThresholdMinutes" INTEGER NOT NULL DEFAULT 60,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SlaPolicy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupportConversation" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "priority" TEXT NOT NULL DEFAULT 'NORMAL',
    "assignedToStaffId" TEXT,
    "teamId" TEXT,
    "relatedOrderId" TEXT,
    "relatedPaymentId" TEXT,
    "relatedCourseId" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "resolvedByStaffId" TEXT,
    "lastStudentReadAt" TIMESTAMP(3),
    "lastStaffReadAt" TIMESTAMP(3),
    "firstResponseTarget" TIMESTAMP(3),
    "resolutionTarget" TIMESTAMP(3),
    "firstResponseAt" TIMESTAMP(3),
    "slaStatus" TEXT NOT NULL DEFAULT 'ON_TRACK',
    "handoverSummary" TEXT,
    "lastHandoverAt" TIMESTAMP(3),
    "lastHandoverByStaffId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SupportConversation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupportMessage" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "senderId" TEXT NOT NULL,
    "senderType" TEXT NOT NULL DEFAULT 'USER',
    "body" TEXT NOT NULL,
    "isInternalNote" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SupportMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupportAttachment" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "messageId" TEXT,
    "uploadedById" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "originalName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "fileSizeBytes" INTEGER NOT NULL,
    "storagePath" TEXT NOT NULL,
    "isPurged" BOOLEAN NOT NULL DEFAULT false,
    "purgedAt" TIMESTAMP(3),
    "purgeAfter" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SupportAttachment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FeatureDefinition" (
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "isKillSwitch" BOOLEAN NOT NULL DEFAULT false,
    "killReason" TEXT,
    "updatedByAdminId" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FeatureDefinition_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "FeatureOverride" (
    "id" TEXT NOT NULL,
    "featureKey" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "reason" TEXT,
    "expiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FeatureOverride_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TrustedDevice" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "deviceLabel" TEXT,
    "browser" TEXT,
    "operatingSystem" TEXT,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "lastUsedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),
    "revokeReason" TEXT,

    CONSTRAINT "TrustedDevice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Tag" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "color" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Tag_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CourseTag" (
    "courseId" TEXT NOT NULL,
    "tagId" TEXT NOT NULL,
    "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CourseTag_pkey" PRIMARY KEY ("courseId","tagId")
);

-- CreateTable
CREATE TABLE "ContactSubmission" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "ipAddress" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ContactSubmission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CourseCategory" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "icon" TEXT,
    "displayOrder" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CourseCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HomepageRow" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "subtitle" TEXT,
    "rowType" TEXT NOT NULL DEFAULT 'CURATED_COURSES',
    "displayOrder" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "configJson" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HomepageRow_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HomepageRowCourse" (
    "id" TEXT NOT NULL,
    "rowId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "HomepageRowCourse_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CourseReview" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "rating" INTEGER NOT NULL,
    "title" TEXT,
    "content" TEXT NOT NULL,
    "verificationType" TEXT NOT NULL DEFAULT 'VERIFIED_PURCHASE',
    "status" TEXT NOT NULL DEFAULT 'PUBLISHED',
    "helpfulCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CourseReview_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecentlyViewedCourse" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "viewedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RecentlyViewedCourse_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CourseWishlist" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CourseWishlist_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LearningTrack" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "icon" TEXT,
    "color" TEXT,
    "displayOrder" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LearningTrack_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TrackCourse" (
    "id" TEXT NOT NULL,
    "trackId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "TrackCourse_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Workspace" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "courseId" TEXT,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Workspace_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Folder" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "parentId" TEXT,
    "name" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "depth" INTEGER NOT NULL DEFAULT 0,
    "color" TEXT,
    "icon" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isDeleted" BOOLEAN NOT NULL DEFAULT false,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Folder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Asset" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "provider" TEXT NOT NULL DEFAULT 'bunny_stream',
    "providerRef" TEXT NOT NULL,
    "providerLibraryId" TEXT,
    "fileName" TEXT,
    "fileSize" BIGINT NOT NULL DEFAULT 0,
    "mimeType" TEXT,
    "extension" TEXT,
    "duration" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "width" INTEGER NOT NULL DEFAULT 0,
    "height" INTEGER NOT NULL DEFAULT 0,
    "thumbnailUrl" TEXT,
    "status" TEXT NOT NULL DEFAULT 'READY',
    "metadata" TEXT,
    "isDeleted" BOOLEAN NOT NULL DEFAULT false,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Asset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssetPlacement" (
    "id" TEXT NOT NULL,
    "folderId" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "customName" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AssetPlacement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CourseAssociation" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'PRIMARY',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CourseAssociation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LectureAssociation" (
    "id" TEXT NOT NULL,
    "lectureId" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'PRIMARY_VIDEO',
    "isDownloadable" BOOLEAN NOT NULL DEFAULT false,
    "studentVisibility" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LectureAssociation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssetVersion" (
    "id" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "versionNumber" INTEGER NOT NULL DEFAULT 1,
    "fileSize" BIGINT NOT NULL DEFAULT 0,
    "providerRef" TEXT NOT NULL,
    "changeSummary" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AssetVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkspaceUploadJob" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "targetFolderId" TEXT,
    "assetId" TEXT,
    "fileName" TEXT NOT NULL,
    "fileSize" BIGINT NOT NULL DEFAULT 0,
    "mimeType" TEXT,
    "provider" TEXT NOT NULL,
    "providerTicket" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "progressPct" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkspaceUploadJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkspaceAuditEvent" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "details" TEXT,
    "actorId" TEXT,
    "actorEmail" TEXT,
    "ipAddress" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorkspaceAuditEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DesktopAuthCode" (
    "id" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "codeChallenge" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "clientDeviceId" TEXT NOT NULL,
    "deviceLabel" TEXT NOT NULL,
    "redirectUri" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DesktopAuthCode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DesktopDevice" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "clientDeviceId" TEXT NOT NULL,
    "deviceLabel" TEXT NOT NULL,
    "osVersion" TEXT,
    "appVersion" TEXT,
    "ipAddress" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "refreshTokenHash" TEXT,
    "refreshTokenExpiresAt" TIMESTAMP(3),
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),
    "revokedReason" TEXT,

    CONSTRAINT "DesktopDevice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MfaEmailCode" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "attemptsCount" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 5,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MfaEmailCode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentReconciliationBatch" (
    "id" TEXT NOT NULL,
    "bankAccountId" TEXT NOT NULL,
    "uploadedByUserId" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "fileFormat" TEXT NOT NULL,
    "fileChecksum" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'UPLOADED',
    "statementStartDate" TIMESTAMP(3),
    "statementEndDate" TIMESTAMP(3),
    "totalLines" INTEGER NOT NULL DEFAULT 0,
    "totalCreditsMinor" BIGINT NOT NULL DEFAULT 0,
    "totalDebitsMinor" BIGINT NOT NULL DEFAULT 0,
    "matchedCount" INTEGER NOT NULL DEFAULT 0,
    "settledCount" INTEGER NOT NULL DEFAULT 0,
    "unmatchedCount" INTEGER NOT NULL DEFAULT 0,
    "duplicateLinesCount" INTEGER NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL DEFAULT 'PKR',
    "metadataJson" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PaymentReconciliationBatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentReconciliationLine" (
    "id" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "lineNumber" INTEGER NOT NULL,
    "lineFingerprint" TEXT NOT NULL,
    "fingerprintType" TEXT NOT NULL DEFAULT 'AUTHORITATIVE_TXID',
    "bankTransactionId" TEXT,
    "bookingDate" TIMESTAMP(3) NOT NULL,
    "valueDate" TIMESTAMP(3),
    "amountMinor" BIGINT NOT NULL,
    "balanceAfterMinor" BIGINT,
    "direction" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "rawNarrative" TEXT NOT NULL,
    "extractedReference" TEXT,
    "counterpartyName" TEXT,
    "counterpartyAccount" TEXT,
    "suggestedOrderId" TEXT,
    "suggestedPaymentAttemptId" TEXT,
    "matchConfidence" INTEGER,
    "matchReasonsJson" TEXT,
    "status" TEXT NOT NULL DEFAULT 'UNMATCHED',
    "settledByUserId" TEXT,
    "settledAt" TIMESTAMP(3),
    "rejectionReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PaymentReconciliationLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentDeadLetterJob" (
    "id" TEXT NOT NULL,
    "jobType" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "orderId" TEXT,
    "paymentAttemptId" TEXT,
    "webhookEventId" TEXT,
    "payloadJson" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 5,
    "backoffExponent" DOUBLE PRECISION NOT NULL DEFAULT 2.0,
    "nextRetryAt" TIMESTAMP(3),
    "lastAttemptAt" TIMESTAMP(3),
    "errorCode" TEXT,
    "errorCategory" TEXT,
    "lastError" TEXT,
    "lastErrorDetailsJson" TEXT,
    "diagnosticMetadataJson" TEXT,
    "resolvedByUserId" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "resolutionNotes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PaymentDeadLetterJob_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "User_username_key" ON "User"("username");

-- CreateIndex
CREATE UNIQUE INDEX "User_ownerClaimTokenHash_key" ON "User"("ownerClaimTokenHash");

-- CreateIndex
CREATE UNIQUE INDEX "User_referralCode_key" ON "User"("referralCode");

-- CreateIndex
CREATE INDEX "User_staffBranchId_idx" ON "User"("staffBranchId");

-- CreateIndex
CREATE INDEX "User_staffRoleId_idx" ON "User"("staffRoleId");

-- CreateIndex
CREATE INDEX "User_role_status_idx" ON "User"("role", "status");

-- CreateIndex
CREATE INDEX "User_status_createdAt_idx" ON "User"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Course_slug_key" ON "Course"("slug");

-- CreateIndex
CREATE INDEX "Course_categoryId_idx" ON "Course"("categoryId");

-- CreateIndex
CREATE INDEX "Course_status_sortOrder_idx" ON "Course"("status", "sortOrder");

-- CreateIndex
CREATE INDEX "Course_status_category_idx" ON "Course"("status", "category");

-- CreateIndex
CREATE INDEX "Section_courseId_status_sortOrder_idx" ON "Section"("courseId", "status", "sortOrder");

-- CreateIndex
CREATE INDEX "Lecture_sectionId_status_sortOrder_idx" ON "Lecture"("sectionId", "status", "sortOrder");

-- CreateIndex
CREATE INDEX "Lecture_bunnyVideoId_idx" ON "Lecture"("bunnyVideoId");

-- CreateIndex
CREATE INDEX "Progress_lectureId_idx" ON "Progress"("lectureId");

-- CreateIndex
CREATE INDEX "Progress_userId_lastWatchedAt_idx" ON "Progress"("userId", "lastWatchedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Progress_userId_lectureId_key" ON "Progress"("userId", "lectureId");

-- CreateIndex
CREATE INDEX "Note_userId_updatedAt_idx" ON "Note"("userId", "updatedAt");

-- CreateIndex
CREATE INDEX "Note_lectureId_idx" ON "Note"("lectureId");

-- CreateIndex
CREATE INDEX "Note_courseId_idx" ON "Note"("courseId");

-- CreateIndex
CREATE INDEX "Bookmark_userId_courseId_idx" ON "Bookmark"("userId", "courseId");

-- CreateIndex
CREATE INDEX "Bookmark_lectureId_idx" ON "Bookmark"("lectureId");

-- CreateIndex
CREATE INDEX "Bookmark_courseId_idx" ON "Bookmark"("courseId");

-- CreateIndex
CREATE UNIQUE INDEX "Bookmark_userId_lectureId_key" ON "Bookmark"("userId", "lectureId");

-- CreateIndex
CREATE INDEX "Attachment_lectureId_idx" ON "Attachment"("lectureId");

-- CreateIndex
CREATE INDEX "FxRateHistory_targetCurrency_idx" ON "FxRateHistory"("targetCurrency");

-- CreateIndex
CREATE INDEX "FxRateHistory_createdAt_idx" ON "FxRateHistory"("createdAt");

-- CreateIndex
CREATE INDEX "Enrollment_userId_idx" ON "Enrollment"("userId");

-- CreateIndex
CREATE INDEX "Enrollment_userId_status_idx" ON "Enrollment"("userId", "status");

-- CreateIndex
CREATE INDEX "Enrollment_courseId_idx" ON "Enrollment"("courseId");

-- CreateIndex
CREATE INDEX "Enrollment_status_idx" ON "Enrollment"("status");

-- CreateIndex
CREATE INDEX "Enrollment_subscriptionPeriodId_idx" ON "Enrollment"("subscriptionPeriodId");

-- CreateIndex
CREATE INDEX "Enrollment_paymentId_idx" ON "Enrollment"("paymentId");

-- CreateIndex
CREATE UNIQUE INDEX "Enrollment_userId_courseId_key" ON "Enrollment"("userId", "courseId");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_orderNumber_key" ON "Payment"("orderNumber");

-- CreateIndex
CREATE INDEX "Payment_userId_idx" ON "Payment"("userId");

-- CreateIndex
CREATE INDEX "Payment_courseId_idx" ON "Payment"("courseId");

-- CreateIndex
CREATE INDEX "Payment_offerId_idx" ON "Payment"("offerId");

-- CreateIndex
CREATE INDEX "Payment_tierId_idx" ON "Payment"("tierId");

-- CreateIndex
CREATE INDEX "Payment_status_idx" ON "Payment"("status");

-- CreateIndex
CREATE INDEX "Payment_purpose_idx" ON "Payment"("purpose");

-- CreateIndex
CREATE INDEX "Payment_orderNumber_idx" ON "Payment"("orderNumber");

-- CreateIndex
CREATE INDEX "Payment_isBinned_idx" ON "Payment"("isBinned");

-- CreateIndex
CREATE INDEX "Payment_walletEraId_idx" ON "Payment"("walletEraId");

-- CreateIndex
CREATE INDEX "Payment_orderId_idx" ON "Payment"("orderId");

-- CreateIndex
CREATE INDEX "Payment_paymentAttemptId_idx" ON "Payment"("paymentAttemptId");

-- CreateIndex
CREATE UNIQUE INDEX "Order_orderNumber_key" ON "Order"("orderNumber");

-- CreateIndex
CREATE INDEX "Order_userId_idx" ON "Order"("userId");

-- CreateIndex
CREATE INDEX "Order_courseId_idx" ON "Order"("courseId");

-- CreateIndex
CREATE INDEX "Order_tierId_idx" ON "Order"("tierId");

-- CreateIndex
CREATE INDEX "Order_offerId_idx" ON "Order"("offerId");

-- CreateIndex
CREATE INDEX "Order_status_idx" ON "Order"("status");

-- CreateIndex
CREATE INDEX "Order_purpose_idx" ON "Order"("purpose");

-- CreateIndex
CREATE INDEX "Order_orderNumber_idx" ON "Order"("orderNumber");

-- CreateIndex
CREATE INDEX "Order_createdAt_idx" ON "Order"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentAttempt_settlementReference_key" ON "PaymentAttempt"("settlementReference");

-- CreateIndex
CREATE INDEX "PaymentAttempt_orderId_idx" ON "PaymentAttempt"("orderId");

-- CreateIndex
CREATE INDEX "PaymentAttempt_providerPaymentId_idx" ON "PaymentAttempt"("providerPaymentId");

-- CreateIndex
CREATE INDEX "PaymentAttempt_status_idx" ON "PaymentAttempt"("status");

-- CreateIndex
CREATE INDEX "PaymentAttempt_method_provider_idx" ON "PaymentAttempt"("method", "provider");

-- CreateIndex
CREATE INDEX "PaymentAttempt_bankAccountId_idx" ON "PaymentAttempt"("bankAccountId");

-- CreateIndex
CREATE INDEX "PaymentAttempt_settlementReference_idx" ON "PaymentAttempt"("settlementReference");

-- CreateIndex
CREATE INDEX "PaymentAttempt_createdAt_idx" ON "PaymentAttempt"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentAttempt_orderId_attemptNumber_key" ON "PaymentAttempt"("orderId", "attemptNumber");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentAttempt_provider_providerPaymentId_key" ON "PaymentAttempt"("provider", "providerPaymentId");

-- CreateIndex
CREATE INDEX "BankAccount_currency_isEnabled_isArchived_idx" ON "BankAccount"("currency", "isEnabled", "isArchived");

-- CreateIndex
CREATE INDEX "BankAccount_isArchived_displayOrder_idx" ON "BankAccount"("isArchived", "displayOrder");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentMethodAvailability_methodKey_key" ON "PaymentMethodAvailability"("methodKey");

-- CreateIndex
CREATE INDEX "PaymentMethodAvailability_method_currency_idx" ON "PaymentMethodAvailability"("method", "currency");

-- CreateIndex
CREATE INDEX "PaymentMethodAvailability_category_displayOrder_idx" ON "PaymentMethodAvailability"("category", "displayOrder");

-- CreateIndex
CREATE INDEX "PaymentMethodAvailability_adminStatus_idx" ON "PaymentMethodAvailability"("adminStatus");

-- CreateIndex
CREATE INDEX "PaymentWebhookEvent_provider_idx" ON "PaymentWebhookEvent"("provider");

-- CreateIndex
CREATE INDEX "PaymentWebhookEvent_status_idx" ON "PaymentWebhookEvent"("status");

-- CreateIndex
CREATE INDEX "PaymentWebhookEvent_orderId_idx" ON "PaymentWebhookEvent"("orderId");

-- CreateIndex
CREATE INDEX "PaymentWebhookEvent_paymentAttemptId_idx" ON "PaymentWebhookEvent"("paymentAttemptId");

-- CreateIndex
CREATE INDEX "PaymentWebhookEvent_createdAt_idx" ON "PaymentWebhookEvent"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentWebhookEvent_provider_eventId_key" ON "PaymentWebhookEvent"("provider", "eventId");

-- CreateIndex
CREATE INDEX "BunnyWebhookEvent_videoGuid_rawStatusCode_idx" ON "BunnyWebhookEvent"("videoGuid", "rawStatusCode");

-- CreateIndex
CREATE INDEX "BunnyWebhookEvent_payloadHash_idx" ON "BunnyWebhookEvent"("payloadHash");

-- CreateIndex
CREATE INDEX "BunnyWebhookEvent_status_idx" ON "BunnyWebhookEvent"("status");

-- CreateIndex
CREATE INDEX "BunnyWebhookEvent_receivedAt_idx" ON "BunnyWebhookEvent"("receivedAt");

-- CreateIndex
CREATE INDEX "WalletTransaction_userId_idx" ON "WalletTransaction"("userId");

-- CreateIndex
CREATE INDEX "WalletTransaction_userId_createdAt_idx" ON "WalletTransaction"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "WalletTransaction_paymentId_idx" ON "WalletTransaction"("paymentId");

-- CreateIndex
CREATE INDEX "WalletTransaction_type_idx" ON "WalletTransaction"("type");

-- CreateIndex
CREATE INDEX "WalletTransaction_status_idx" ON "WalletTransaction"("status");

-- CreateIndex
CREATE INDEX "WalletTransaction_createdAt_idx" ON "WalletTransaction"("createdAt");

-- CreateIndex
CREATE INDEX "WalletTransaction_walletEraId_idx" ON "WalletTransaction"("walletEraId");

-- CreateIndex
CREATE INDEX "WalletEra_userId_idx" ON "WalletEra"("userId");

-- CreateIndex
CREATE INDEX "WalletEra_userId_eraNumber_idx" ON "WalletEra"("userId", "eraNumber");

-- CreateIndex
CREATE UNIQUE INDEX "WalletEra_userId_eraNumber_key" ON "WalletEra"("userId", "eraNumber");

-- CreateIndex
CREATE INDEX "AuditLog_userId_idx" ON "AuditLog"("userId");

-- CreateIndex
CREATE INDEX "AuditLog_action_idx" ON "AuditLog"("action");

-- CreateIndex
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "EmailVerificationToken_tokenHash_key" ON "EmailVerificationToken"("tokenHash");

-- CreateIndex
CREATE INDEX "EmailVerificationToken_userId_idx" ON "EmailVerificationToken"("userId");

-- CreateIndex
CREATE INDEX "EmailVerificationToken_tokenHash_idx" ON "EmailVerificationToken"("tokenHash");

-- CreateIndex
CREATE INDEX "AccountAction_userId_idx" ON "AccountAction"("userId");

-- CreateIndex
CREATE INDEX "AccountAction_action_idx" ON "AccountAction"("action");

-- CreateIndex
CREATE INDEX "AccountAction_createdAt_idx" ON "AccountAction"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "MembershipTier_slug_key" ON "MembershipTier"("slug");

-- CreateIndex
CREATE INDEX "MembershipTier_slug_idx" ON "MembershipTier"("slug");

-- CreateIndex
CREATE INDEX "MembershipTier_isActive_idx" ON "MembershipTier"("isActive");

-- CreateIndex
CREATE INDEX "MembershipTier_displayOrder_idx" ON "MembershipTier"("displayOrder");

-- CreateIndex
CREATE INDEX "CourseAccessRule_courseId_idx" ON "CourseAccessRule"("courseId");

-- CreateIndex
CREATE INDEX "CourseAccessRule_tierId_idx" ON "CourseAccessRule"("tierId");

-- CreateIndex
CREATE UNIQUE INDEX "CourseAccessRule_courseId_tierId_key" ON "CourseAccessRule"("courseId", "tierId");

-- CreateIndex
CREATE INDEX "Offer_status_idx" ON "Offer"("status");

-- CreateIndex
CREATE INDEX "Offer_eligibility_idx" ON "Offer"("eligibility");

-- CreateIndex
CREATE INDEX "SubscriptionPeriod_userId_idx" ON "SubscriptionPeriod"("userId");

-- CreateIndex
CREATE INDEX "SubscriptionPeriod_userId_status_expiresAt_idx" ON "SubscriptionPeriod"("userId", "status", "expiresAt");

-- CreateIndex
CREATE INDEX "SubscriptionPeriod_offerId_idx" ON "SubscriptionPeriod"("offerId");

-- CreateIndex
CREATE INDEX "SubscriptionPeriod_tierId_idx" ON "SubscriptionPeriod"("tierId");

-- CreateIndex
CREATE INDEX "SubscriptionPeriod_paymentId_idx" ON "SubscriptionPeriod"("paymentId");

-- CreateIndex
CREATE INDEX "SubscriptionPeriod_status_idx" ON "SubscriptionPeriod"("status");

-- CreateIndex
CREATE INDEX "SubscriptionPeriod_expiresAt_idx" ON "SubscriptionPeriod"("expiresAt");

-- CreateIndex
CREATE INDEX "LoyaltyTransaction_userId_idx" ON "LoyaltyTransaction"("userId");

-- CreateIndex
CREATE INDEX "LoyaltyTransaction_type_idx" ON "LoyaltyTransaction"("type");

-- CreateIndex
CREATE INDEX "LoyaltyTransaction_createdAt_idx" ON "LoyaltyTransaction"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Referral_referredUserId_key" ON "Referral"("referredUserId");

-- CreateIndex
CREATE INDEX "Referral_referrerId_idx" ON "Referral"("referrerId");

-- CreateIndex
CREATE INDEX "Referral_referralCode_idx" ON "Referral"("referralCode");

-- CreateIndex
CREATE INDEX "Referral_status_idx" ON "Referral"("status");

-- CreateIndex
CREATE INDEX "Referral_paymentId_idx" ON "Referral"("paymentId");

-- CreateIndex
CREATE INDEX "Reward_status_idx" ON "Reward"("status");

-- CreateIndex
CREATE INDEX "Reward_displayOrder_idx" ON "Reward"("displayOrder");

-- CreateIndex
CREATE INDEX "RewardRedemption_userId_idx" ON "RewardRedemption"("userId");

-- CreateIndex
CREATE INDEX "RewardRedemption_rewardId_idx" ON "RewardRedemption"("rewardId");

-- CreateIndex
CREATE INDEX "RewardRedemption_subscriptionPeriodId_idx" ON "RewardRedemption"("subscriptionPeriodId");

-- CreateIndex
CREATE INDEX "RewardRedemption_status_idx" ON "RewardRedemption"("status");

-- CreateIndex
CREATE INDEX "RewardRedemption_createdAt_idx" ON "RewardRedemption"("createdAt");

-- CreateIndex
CREATE INDEX "Notification_userId_idx" ON "Notification"("userId");

-- CreateIndex
CREATE INDEX "Notification_userId_isRead_idx" ON "Notification"("userId", "isRead");

-- CreateIndex
CREATE INDEX "Notification_userId_createdAt_idx" ON "Notification"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "Notification_isRead_idx" ON "Notification"("isRead");

-- CreateIndex
CREATE INDEX "Notification_createdAt_idx" ON "Notification"("createdAt");

-- CreateIndex
CREATE INDEX "Notification_emailProviderId_idx" ON "Notification"("emailProviderId");

-- CreateIndex
CREATE UNIQUE INDEX "EmailDeliveryAttempt_providerMessageId_key" ON "EmailDeliveryAttempt"("providerMessageId");

-- CreateIndex
CREATE INDEX "EmailDeliveryAttempt_notificationId_idx" ON "EmailDeliveryAttempt"("notificationId");

-- CreateIndex
CREATE INDEX "EmailDeliveryAttempt_providerMessageId_idx" ON "EmailDeliveryAttempt"("providerMessageId");

-- CreateIndex
CREATE INDEX "EmailDeliveryAttempt_status_idx" ON "EmailDeliveryAttempt"("status");

-- CreateIndex
CREATE UNIQUE INDEX "EmailWebhookEvent_svixId_key" ON "EmailWebhookEvent"("svixId");

-- CreateIndex
CREATE INDEX "EmailWebhookEvent_emailProviderId_idx" ON "EmailWebhookEvent"("emailProviderId");

-- CreateIndex
CREATE INDEX "EmailWebhookEvent_eventType_idx" ON "EmailWebhookEvent"("eventType");

-- CreateIndex
CREATE INDEX "EmailWebhookEvent_notificationId_idx" ON "EmailWebhookEvent"("notificationId");

-- CreateIndex
CREATE INDEX "EmailWebhookEvent_attemptId_idx" ON "EmailWebhookEvent"("attemptId");

-- CreateIndex
CREATE INDEX "EmailWebhookEvent_processedAt_idx" ON "EmailWebhookEvent"("processedAt");

-- CreateIndex
CREATE INDEX "FAQ_status_idx" ON "FAQ"("status");

-- CreateIndex
CREATE INDEX "FAQ_category_idx" ON "FAQ"("category");

-- CreateIndex
CREATE INDEX "FAQ_displayOrder_idx" ON "FAQ"("displayOrder");

-- CreateIndex
CREATE UNIQUE INDEX "UserSession_sessionToken_key" ON "UserSession"("sessionToken");

-- CreateIndex
CREATE INDEX "UserSession_userId_idx" ON "UserSession"("userId");

-- CreateIndex
CREATE INDEX "UserSession_sessionToken_idx" ON "UserSession"("sessionToken");

-- CreateIndex
CREATE INDEX "UserSession_revokedAt_idx" ON "UserSession"("revokedAt");

-- CreateIndex
CREATE INDEX "UserSession_expiresAt_idx" ON "UserSession"("expiresAt");

-- CreateIndex
CREATE INDEX "RolePermission_role_idx" ON "RolePermission"("role");

-- CreateIndex
CREATE UNIQUE INDEX "RolePermission_role_permission_key" ON "RolePermission"("role", "permission");

-- CreateIndex
CREATE INDEX "StaffPermissionOverride_userId_idx" ON "StaffPermissionOverride"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "StaffPermissionOverride_userId_permission_key" ON "StaffPermissionOverride"("userId", "permission");

-- CreateIndex
CREATE UNIQUE INDEX "PlatformInvitation_tokenHash_key" ON "PlatformInvitation"("tokenHash");

-- CreateIndex
CREATE INDEX "PlatformInvitation_email_idx" ON "PlatformInvitation"("email");

-- CreateIndex
CREATE INDEX "PlatformInvitation_tokenHash_idx" ON "PlatformInvitation"("tokenHash");

-- CreateIndex
CREATE INDEX "PlatformInvitation_status_idx" ON "PlatformInvitation"("status");

-- CreateIndex
CREATE INDEX "PlatformInvitation_invitedByAdminId_idx" ON "PlatformInvitation"("invitedByAdminId");

-- CreateIndex
CREATE UNIQUE INDEX "StaffBranch_code_key" ON "StaffBranch"("code");

-- CreateIndex
CREATE UNIQUE INDEX "StaffRole_code_key" ON "StaffRole"("code");

-- CreateIndex
CREATE INDEX "StaffRole_branchId_idx" ON "StaffRole"("branchId");

-- CreateIndex
CREATE INDEX "StaffRole_parentRoleId_idx" ON "StaffRole"("parentRoleId");

-- CreateIndex
CREATE UNIQUE INDEX "StaffTeam_code_key" ON "StaffTeam"("code");

-- CreateIndex
CREATE INDEX "StaffTeam_branchId_idx" ON "StaffTeam"("branchId");

-- CreateIndex
CREATE INDEX "StaffTeam_teamLeadId_idx" ON "StaffTeam"("teamLeadId");

-- CreateIndex
CREATE INDEX "StaffTeamMembership_userId_idx" ON "StaffTeamMembership"("userId");

-- CreateIndex
CREATE INDEX "StaffTeamMembership_teamId_idx" ON "StaffTeamMembership"("teamId");

-- CreateIndex
CREATE UNIQUE INDEX "StaffTeamMembership_userId_teamId_key" ON "StaffTeamMembership"("userId", "teamId");

-- CreateIndex
CREATE INDEX "TemporaryPermissionGrant_userId_status_idx" ON "TemporaryPermissionGrant"("userId", "status");

-- CreateIndex
CREATE INDEX "TemporaryPermissionGrant_grantorId_idx" ON "TemporaryPermissionGrant"("grantorId");

-- CreateIndex
CREATE INDEX "TemporaryPermissionGrant_revokedById_idx" ON "TemporaryPermissionGrant"("revokedById");

-- CreateIndex
CREATE INDEX "TemporaryPermissionGrant_expiresAt_idx" ON "TemporaryPermissionGrant"("expiresAt");

-- CreateIndex
CREATE INDEX "PermissionRequest_userId_status_idx" ON "PermissionRequest"("userId", "status");

-- CreateIndex
CREATE INDEX "PermissionRequest_reviewedById_idx" ON "PermissionRequest"("reviewedById");

-- CreateIndex
CREATE INDEX "PermissionRequest_status_idx" ON "PermissionRequest"("status");

-- CreateIndex
CREATE INDEX "StaffDelegation_delegateId_status_idx" ON "StaffDelegation"("delegateId", "status");

-- CreateIndex
CREATE INDEX "StaffDelegation_delegatorId_idx" ON "StaffDelegation"("delegatorId");

-- CreateIndex
CREATE INDEX "StaffDelegation_expiresAt_idx" ON "StaffDelegation"("expiresAt");

-- CreateIndex
CREATE INDEX "BreakGlassSession_userId_idx" ON "BreakGlassSession"("userId");

-- CreateIndex
CREATE INDEX "SensitiveActionApproval_requesterId_idx" ON "SensitiveActionApproval"("requesterId");

-- CreateIndex
CREATE INDEX "SensitiveActionApproval_approverId_idx" ON "SensitiveActionApproval"("approverId");

-- CreateIndex
CREATE INDEX "SensitiveActionApproval_status_idx" ON "SensitiveActionApproval"("status");

-- CreateIndex
CREATE UNIQUE INDEX "StaffAvailability_userId_key" ON "StaffAvailability"("userId");

-- CreateIndex
CREATE INDEX "SavedSupportView_userId_idx" ON "SavedSupportView"("userId");

-- CreateIndex
CREATE INDEX "SavedSupportView_teamId_idx" ON "SavedSupportView"("teamId");

-- CreateIndex
CREATE UNIQUE INDEX "SlaPolicy_priority_key" ON "SlaPolicy"("priority");

-- CreateIndex
CREATE INDEX "SupportConversation_userId_idx" ON "SupportConversation"("userId");

-- CreateIndex
CREATE INDEX "SupportConversation_userId_updatedAt_idx" ON "SupportConversation"("userId", "updatedAt");

-- CreateIndex
CREATE INDEX "SupportConversation_assignedToStaffId_idx" ON "SupportConversation"("assignedToStaffId");

-- CreateIndex
CREATE INDEX "SupportConversation_teamId_idx" ON "SupportConversation"("teamId");

-- CreateIndex
CREATE INDEX "SupportConversation_status_idx" ON "SupportConversation"("status");

-- CreateIndex
CREATE INDEX "SupportConversation_category_idx" ON "SupportConversation"("category");

-- CreateIndex
CREATE INDEX "SupportConversation_slaStatus_idx" ON "SupportConversation"("slaStatus");

-- CreateIndex
CREATE INDEX "SupportConversation_createdAt_idx" ON "SupportConversation"("createdAt");

-- CreateIndex
CREATE INDEX "SupportMessage_conversationId_idx" ON "SupportMessage"("conversationId");

-- CreateIndex
CREATE INDEX "SupportMessage_conversationId_isInternalNote_createdAt_idx" ON "SupportMessage"("conversationId", "isInternalNote", "createdAt");

-- CreateIndex
CREATE INDEX "SupportMessage_senderId_idx" ON "SupportMessage"("senderId");

-- CreateIndex
CREATE INDEX "SupportMessage_createdAt_idx" ON "SupportMessage"("createdAt");

-- CreateIndex
CREATE INDEX "SupportAttachment_conversationId_idx" ON "SupportAttachment"("conversationId");

-- CreateIndex
CREATE INDEX "SupportAttachment_messageId_idx" ON "SupportAttachment"("messageId");

-- CreateIndex
CREATE INDEX "SupportAttachment_uploadedById_idx" ON "SupportAttachment"("uploadedById");

-- CreateIndex
CREATE INDEX "SupportAttachment_purgeAfter_idx" ON "SupportAttachment"("purgeAfter");

-- CreateIndex
CREATE INDEX "SupportAttachment_isPurged_idx" ON "SupportAttachment"("isPurged");

-- CreateIndex
CREATE INDEX "FeatureOverride_userId_idx" ON "FeatureOverride"("userId");

-- CreateIndex
CREATE INDEX "FeatureOverride_featureKey_idx" ON "FeatureOverride"("featureKey");

-- CreateIndex
CREATE UNIQUE INDEX "FeatureOverride_featureKey_userId_key" ON "FeatureOverride"("featureKey", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "TrustedDevice_tokenHash_key" ON "TrustedDevice"("tokenHash");

-- CreateIndex
CREATE INDEX "TrustedDevice_userId_idx" ON "TrustedDevice"("userId");

-- CreateIndex
CREATE INDEX "TrustedDevice_tokenHash_idx" ON "TrustedDevice"("tokenHash");

-- CreateIndex
CREATE INDEX "TrustedDevice_expiresAt_idx" ON "TrustedDevice"("expiresAt");

-- CreateIndex
CREATE INDEX "TrustedDevice_revokedAt_idx" ON "TrustedDevice"("revokedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Tag_slug_key" ON "Tag"("slug");

-- CreateIndex
CREATE INDEX "Tag_slug_idx" ON "Tag"("slug");

-- CreateIndex
CREATE INDEX "CourseTag_courseId_idx" ON "CourseTag"("courseId");

-- CreateIndex
CREATE INDEX "CourseTag_tagId_idx" ON "CourseTag"("tagId");

-- CreateIndex
CREATE INDEX "ContactSubmission_userId_idx" ON "ContactSubmission"("userId");

-- CreateIndex
CREATE INDEX "ContactSubmission_email_idx" ON "ContactSubmission"("email");

-- CreateIndex
CREATE INDEX "ContactSubmission_createdAt_idx" ON "ContactSubmission"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "CourseCategory_name_key" ON "CourseCategory"("name");

-- CreateIndex
CREATE UNIQUE INDEX "CourseCategory_slug_key" ON "CourseCategory"("slug");

-- CreateIndex
CREATE INDEX "CourseCategory_slug_idx" ON "CourseCategory"("slug");

-- CreateIndex
CREATE INDEX "CourseCategory_displayOrder_idx" ON "CourseCategory"("displayOrder");

-- CreateIndex
CREATE INDEX "CourseCategory_isActive_idx" ON "CourseCategory"("isActive");

-- CreateIndex
CREATE INDEX "HomepageRow_displayOrder_idx" ON "HomepageRow"("displayOrder");

-- CreateIndex
CREATE INDEX "HomepageRow_isActive_idx" ON "HomepageRow"("isActive");

-- CreateIndex
CREATE INDEX "HomepageRowCourse_rowId_idx" ON "HomepageRowCourse"("rowId");

-- CreateIndex
CREATE INDEX "HomepageRowCourse_courseId_idx" ON "HomepageRowCourse"("courseId");

-- CreateIndex
CREATE INDEX "HomepageRowCourse_sortOrder_idx" ON "HomepageRowCourse"("sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "HomepageRowCourse_rowId_courseId_key" ON "HomepageRowCourse"("rowId", "courseId");

-- CreateIndex
CREATE INDEX "CourseReview_courseId_idx" ON "CourseReview"("courseId");

-- CreateIndex
CREATE INDEX "CourseReview_userId_idx" ON "CourseReview"("userId");

-- CreateIndex
CREATE INDEX "CourseReview_status_idx" ON "CourseReview"("status");

-- CreateIndex
CREATE INDEX "CourseReview_rating_idx" ON "CourseReview"("rating");

-- CreateIndex
CREATE UNIQUE INDEX "CourseReview_courseId_userId_key" ON "CourseReview"("courseId", "userId");

-- CreateIndex
CREATE INDEX "RecentlyViewedCourse_userId_viewedAt_idx" ON "RecentlyViewedCourse"("userId", "viewedAt" DESC);

-- CreateIndex
CREATE INDEX "RecentlyViewedCourse_courseId_idx" ON "RecentlyViewedCourse"("courseId");

-- CreateIndex
CREATE UNIQUE INDEX "RecentlyViewedCourse_userId_courseId_key" ON "RecentlyViewedCourse"("userId", "courseId");

-- CreateIndex
CREATE INDEX "CourseWishlist_userId_idx" ON "CourseWishlist"("userId");

-- CreateIndex
CREATE INDEX "CourseWishlist_courseId_idx" ON "CourseWishlist"("courseId");

-- CreateIndex
CREATE UNIQUE INDEX "CourseWishlist_userId_courseId_key" ON "CourseWishlist"("userId", "courseId");

-- CreateIndex
CREATE UNIQUE INDEX "LearningTrack_slug_key" ON "LearningTrack"("slug");

-- CreateIndex
CREATE INDEX "LearningTrack_slug_idx" ON "LearningTrack"("slug");

-- CreateIndex
CREATE INDEX "LearningTrack_displayOrder_idx" ON "LearningTrack"("displayOrder");

-- CreateIndex
CREATE INDEX "LearningTrack_isActive_idx" ON "LearningTrack"("isActive");

-- CreateIndex
CREATE INDEX "TrackCourse_trackId_idx" ON "TrackCourse"("trackId");

-- CreateIndex
CREATE INDEX "TrackCourse_courseId_idx" ON "TrackCourse"("courseId");

-- CreateIndex
CREATE INDEX "TrackCourse_sortOrder_idx" ON "TrackCourse"("sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "TrackCourse_trackId_courseId_key" ON "TrackCourse"("trackId", "courseId");

-- CreateIndex
CREATE UNIQUE INDEX "Workspace_slug_key" ON "Workspace"("slug");

-- CreateIndex
CREATE INDEX "Workspace_courseId_idx" ON "Workspace"("courseId");

-- CreateIndex
CREATE INDEX "Folder_workspaceId_parentId_idx" ON "Folder"("workspaceId", "parentId");

-- CreateIndex
CREATE INDEX "Folder_parentId_idx" ON "Folder"("parentId");

-- CreateIndex
CREATE INDEX "Folder_path_idx" ON "Folder"("path");

-- CreateIndex
CREATE INDEX "Folder_isDeleted_idx" ON "Folder"("isDeleted");

-- CreateIndex
CREATE INDEX "Asset_workspaceId_type_status_idx" ON "Asset"("workspaceId", "type", "status");

-- CreateIndex
CREATE INDEX "Asset_provider_providerRef_idx" ON "Asset"("provider", "providerRef");

-- CreateIndex
CREATE INDEX "Asset_isDeleted_idx" ON "Asset"("isDeleted");

-- CreateIndex
CREATE INDEX "AssetPlacement_folderId_sortOrder_idx" ON "AssetPlacement"("folderId", "sortOrder");

-- CreateIndex
CREATE INDEX "AssetPlacement_assetId_idx" ON "AssetPlacement"("assetId");

-- CreateIndex
CREATE UNIQUE INDEX "AssetPlacement_folderId_assetId_key" ON "AssetPlacement"("folderId", "assetId");

-- CreateIndex
CREATE INDEX "CourseAssociation_courseId_idx" ON "CourseAssociation"("courseId");

-- CreateIndex
CREATE INDEX "CourseAssociation_assetId_idx" ON "CourseAssociation"("assetId");

-- CreateIndex
CREATE UNIQUE INDEX "CourseAssociation_courseId_assetId_key" ON "CourseAssociation"("courseId", "assetId");

-- CreateIndex
CREATE INDEX "LectureAssociation_lectureId_idx" ON "LectureAssociation"("lectureId");

-- CreateIndex
CREATE INDEX "LectureAssociation_assetId_idx" ON "LectureAssociation"("assetId");

-- CreateIndex
CREATE UNIQUE INDEX "LectureAssociation_lectureId_assetId_key" ON "LectureAssociation"("lectureId", "assetId");

-- CreateIndex
CREATE INDEX "AssetVersion_assetId_idx" ON "AssetVersion"("assetId");

-- CreateIndex
CREATE UNIQUE INDEX "AssetVersion_assetId_versionNumber_key" ON "AssetVersion"("assetId", "versionNumber");

-- CreateIndex
CREATE INDEX "WorkspaceUploadJob_workspaceId_status_idx" ON "WorkspaceUploadJob"("workspaceId", "status");

-- CreateIndex
CREATE INDEX "WorkspaceUploadJob_targetFolderId_idx" ON "WorkspaceUploadJob"("targetFolderId");

-- CreateIndex
CREATE INDEX "WorkspaceUploadJob_assetId_idx" ON "WorkspaceUploadJob"("assetId");

-- CreateIndex
CREATE INDEX "WorkspaceAuditEvent_workspaceId_createdAt_idx" ON "WorkspaceAuditEvent"("workspaceId", "createdAt");

-- CreateIndex
CREATE INDEX "WorkspaceAuditEvent_entityId_idx" ON "WorkspaceAuditEvent"("entityId");

-- CreateIndex
CREATE UNIQUE INDEX "DesktopAuthCode_codeHash_key" ON "DesktopAuthCode"("codeHash");

-- CreateIndex
CREATE INDEX "DesktopAuthCode_codeHash_idx" ON "DesktopAuthCode"("codeHash");

-- CreateIndex
CREATE INDEX "DesktopAuthCode_expiresAt_idx" ON "DesktopAuthCode"("expiresAt");

-- CreateIndex
CREATE INDEX "DesktopAuthCode_userId_idx" ON "DesktopAuthCode"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "DesktopDevice_refreshTokenHash_key" ON "DesktopDevice"("refreshTokenHash");

-- CreateIndex
CREATE INDEX "DesktopDevice_userId_idx" ON "DesktopDevice"("userId");

-- CreateIndex
CREATE INDEX "DesktopDevice_clientDeviceId_idx" ON "DesktopDevice"("clientDeviceId");

-- CreateIndex
CREATE INDEX "DesktopDevice_refreshTokenHash_idx" ON "DesktopDevice"("refreshTokenHash");

-- CreateIndex
CREATE INDEX "DesktopDevice_status_idx" ON "DesktopDevice"("status");

-- CreateIndex
CREATE UNIQUE INDEX "DesktopDevice_userId_clientDeviceId_key" ON "DesktopDevice"("userId", "clientDeviceId");

-- CreateIndex
CREATE INDEX "MfaEmailCode_userId_expiresAt_idx" ON "MfaEmailCode"("userId", "expiresAt");

-- CreateIndex
CREATE INDEX "MfaEmailCode_codeHash_idx" ON "MfaEmailCode"("codeHash");

-- CreateIndex
CREATE INDEX "PaymentReconciliationBatch_bankAccountId_createdAt_idx" ON "PaymentReconciliationBatch"("bankAccountId", "createdAt");

-- CreateIndex
CREATE INDEX "PaymentReconciliationBatch_uploadedByUserId_idx" ON "PaymentReconciliationBatch"("uploadedByUserId");

-- CreateIndex
CREATE INDEX "PaymentReconciliationBatch_fileChecksum_idx" ON "PaymentReconciliationBatch"("fileChecksum");

-- CreateIndex
CREATE INDEX "PaymentReconciliationBatch_status_idx" ON "PaymentReconciliationBatch"("status");

-- CreateIndex
CREATE INDEX "PaymentReconciliationLine_batchId_status_idx" ON "PaymentReconciliationLine"("batchId", "status");

-- CreateIndex
CREATE INDEX "PaymentReconciliationLine_suggestedOrderId_idx" ON "PaymentReconciliationLine"("suggestedOrderId");

-- CreateIndex
CREATE INDEX "PaymentReconciliationLine_bookingDate_idx" ON "PaymentReconciliationLine"("bookingDate");

-- CreateIndex
CREATE INDEX "PaymentReconciliationLine_status_idx" ON "PaymentReconciliationLine"("status");

-- CreateIndex
CREATE INDEX "PaymentReconciliationLine_fingerprintType_idx" ON "PaymentReconciliationLine"("fingerprintType");

-- CreateIndex
CREATE INDEX "PaymentReconciliationLine_lineFingerprint_idx" ON "PaymentReconciliationLine"("lineFingerprint");

-- CreateIndex
CREATE INDEX "PaymentDeadLetterJob_state_nextRetryAt_idx" ON "PaymentDeadLetterJob"("state", "nextRetryAt");

-- CreateIndex
CREATE INDEX "PaymentDeadLetterJob_orderId_idx" ON "PaymentDeadLetterJob"("orderId");

-- CreateIndex
CREATE INDEX "PaymentDeadLetterJob_paymentAttemptId_idx" ON "PaymentDeadLetterJob"("paymentAttemptId");

-- CreateIndex
CREATE INDEX "PaymentDeadLetterJob_webhookEventId_idx" ON "PaymentDeadLetterJob"("webhookEventId");

-- CreateIndex
CREATE INDEX "PaymentDeadLetterJob_errorCode_idx" ON "PaymentDeadLetterJob"("errorCode");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_staffBranchId_fkey" FOREIGN KEY ("staffBranchId") REFERENCES "StaffBranch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_staffRoleId_fkey" FOREIGN KEY ("staffRoleId") REFERENCES "StaffRole"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Course" ADD CONSTRAINT "Course_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "CourseCategory"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Section" ADD CONSTRAINT "Section_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Lecture" ADD CONSTRAINT "Lecture_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "Section"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Progress" ADD CONSTRAINT "Progress_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Progress" ADD CONSTRAINT "Progress_lectureId_fkey" FOREIGN KEY ("lectureId") REFERENCES "Lecture"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Note" ADD CONSTRAINT "Note_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Note" ADD CONSTRAINT "Note_lectureId_fkey" FOREIGN KEY ("lectureId") REFERENCES "Lecture"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Note" ADD CONSTRAINT "Note_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bookmark" ADD CONSTRAINT "Bookmark_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bookmark" ADD CONSTRAINT "Bookmark_lectureId_fkey" FOREIGN KEY ("lectureId") REFERENCES "Lecture"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bookmark" ADD CONSTRAINT "Bookmark_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_lectureId_fkey" FOREIGN KEY ("lectureId") REFERENCES "Lecture"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Enrollment" ADD CONSTRAINT "Enrollment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Enrollment" ADD CONSTRAINT "Enrollment_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Enrollment" ADD CONSTRAINT "Enrollment_subscriptionPeriodId_fkey" FOREIGN KEY ("subscriptionPeriodId") REFERENCES "SubscriptionPeriod"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Enrollment" ADD CONSTRAINT "Enrollment_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_offerId_fkey" FOREIGN KEY ("offerId") REFERENCES "Offer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_tierId_fkey" FOREIGN KEY ("tierId") REFERENCES "MembershipTier"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_walletEraId_fkey" FOREIGN KEY ("walletEraId") REFERENCES "WalletEra"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_paymentAttemptId_fkey" FOREIGN KEY ("paymentAttemptId") REFERENCES "PaymentAttempt"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_tierId_fkey" FOREIGN KEY ("tierId") REFERENCES "MembershipTier"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_offerId_fkey" FOREIGN KEY ("offerId") REFERENCES "Offer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentAttempt" ADD CONSTRAINT "PaymentAttempt_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentAttempt" ADD CONSTRAINT "PaymentAttempt_bankAccountId_fkey" FOREIGN KEY ("bankAccountId") REFERENCES "BankAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentWebhookEvent" ADD CONSTRAINT "PaymentWebhookEvent_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentWebhookEvent" ADD CONSTRAINT "PaymentWebhookEvent_paymentAttemptId_fkey" FOREIGN KEY ("paymentAttemptId") REFERENCES "PaymentAttempt"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WalletTransaction" ADD CONSTRAINT "WalletTransaction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WalletTransaction" ADD CONSTRAINT "WalletTransaction_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WalletTransaction" ADD CONSTRAINT "WalletTransaction_walletEraId_fkey" FOREIGN KEY ("walletEraId") REFERENCES "WalletEra"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WalletEra" ADD CONSTRAINT "WalletEra_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmailVerificationToken" ADD CONSTRAINT "EmailVerificationToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccountAction" ADD CONSTRAINT "AccountAction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourseAccessRule" ADD CONSTRAINT "CourseAccessRule_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourseAccessRule" ADD CONSTRAINT "CourseAccessRule_tierId_fkey" FOREIGN KEY ("tierId") REFERENCES "MembershipTier"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubscriptionPeriod" ADD CONSTRAINT "SubscriptionPeriod_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubscriptionPeriod" ADD CONSTRAINT "SubscriptionPeriod_offerId_fkey" FOREIGN KEY ("offerId") REFERENCES "Offer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubscriptionPeriod" ADD CONSTRAINT "SubscriptionPeriod_tierId_fkey" FOREIGN KEY ("tierId") REFERENCES "MembershipTier"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubscriptionPeriod" ADD CONSTRAINT "SubscriptionPeriod_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LoyaltyTransaction" ADD CONSTRAINT "LoyaltyTransaction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Referral" ADD CONSTRAINT "Referral_referrerId_fkey" FOREIGN KEY ("referrerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Referral" ADD CONSTRAINT "Referral_referredUserId_fkey" FOREIGN KEY ("referredUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Referral" ADD CONSTRAINT "Referral_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RewardRedemption" ADD CONSTRAINT "RewardRedemption_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RewardRedemption" ADD CONSTRAINT "RewardRedemption_rewardId_fkey" FOREIGN KEY ("rewardId") REFERENCES "Reward"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RewardRedemption" ADD CONSTRAINT "RewardRedemption_subscriptionPeriodId_fkey" FOREIGN KEY ("subscriptionPeriodId") REFERENCES "SubscriptionPeriod"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmailDeliveryAttempt" ADD CONSTRAINT "EmailDeliveryAttempt_notificationId_fkey" FOREIGN KEY ("notificationId") REFERENCES "Notification"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserSession" ADD CONSTRAINT "UserSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffPermissionOverride" ADD CONSTRAINT "StaffPermissionOverride_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlatformInvitation" ADD CONSTRAINT "PlatformInvitation_invitedByAdminId_fkey" FOREIGN KEY ("invitedByAdminId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffRole" ADD CONSTRAINT "StaffRole_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "StaffBranch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffRole" ADD CONSTRAINT "StaffRole_parentRoleId_fkey" FOREIGN KEY ("parentRoleId") REFERENCES "StaffRole"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffTeam" ADD CONSTRAINT "StaffTeam_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "StaffBranch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffTeam" ADD CONSTRAINT "StaffTeam_teamLeadId_fkey" FOREIGN KEY ("teamLeadId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffTeamMembership" ADD CONSTRAINT "StaffTeamMembership_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffTeamMembership" ADD CONSTRAINT "StaffTeamMembership_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "StaffTeam"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TemporaryPermissionGrant" ADD CONSTRAINT "TemporaryPermissionGrant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TemporaryPermissionGrant" ADD CONSTRAINT "TemporaryPermissionGrant_grantorId_fkey" FOREIGN KEY ("grantorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TemporaryPermissionGrant" ADD CONSTRAINT "TemporaryPermissionGrant_revokedById_fkey" FOREIGN KEY ("revokedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PermissionRequest" ADD CONSTRAINT "PermissionRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PermissionRequest" ADD CONSTRAINT "PermissionRequest_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffDelegation" ADD CONSTRAINT "StaffDelegation_delegatorId_fkey" FOREIGN KEY ("delegatorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffDelegation" ADD CONSTRAINT "StaffDelegation_delegateId_fkey" FOREIGN KEY ("delegateId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BreakGlassSession" ADD CONSTRAINT "BreakGlassSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SensitiveActionApproval" ADD CONSTRAINT "SensitiveActionApproval_requesterId_fkey" FOREIGN KEY ("requesterId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SensitiveActionApproval" ADD CONSTRAINT "SensitiveActionApproval_approverId_fkey" FOREIGN KEY ("approverId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffAvailability" ADD CONSTRAINT "StaffAvailability_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SavedSupportView" ADD CONSTRAINT "SavedSupportView_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SavedSupportView" ADD CONSTRAINT "SavedSupportView_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "StaffTeam"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportConversation" ADD CONSTRAINT "SupportConversation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportConversation" ADD CONSTRAINT "SupportConversation_assignedToStaffId_fkey" FOREIGN KEY ("assignedToStaffId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportConversation" ADD CONSTRAINT "SupportConversation_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "StaffTeam"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportMessage" ADD CONSTRAINT "SupportMessage_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "SupportConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportMessage" ADD CONSTRAINT "SupportMessage_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportAttachment" ADD CONSTRAINT "SupportAttachment_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "SupportConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportAttachment" ADD CONSTRAINT "SupportAttachment_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "SupportMessage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportAttachment" ADD CONSTRAINT "SupportAttachment_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeatureOverride" ADD CONSTRAINT "FeatureOverride_featureKey_fkey" FOREIGN KEY ("featureKey") REFERENCES "FeatureDefinition"("key") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeatureOverride" ADD CONSTRAINT "FeatureOverride_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrustedDevice" ADD CONSTRAINT "TrustedDevice_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourseTag" ADD CONSTRAINT "CourseTag_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourseTag" ADD CONSTRAINT "CourseTag_tagId_fkey" FOREIGN KEY ("tagId") REFERENCES "Tag"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContactSubmission" ADD CONSTRAINT "ContactSubmission_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HomepageRowCourse" ADD CONSTRAINT "HomepageRowCourse_rowId_fkey" FOREIGN KEY ("rowId") REFERENCES "HomepageRow"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HomepageRowCourse" ADD CONSTRAINT "HomepageRowCourse_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourseReview" ADD CONSTRAINT "CourseReview_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourseReview" ADD CONSTRAINT "CourseReview_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecentlyViewedCourse" ADD CONSTRAINT "RecentlyViewedCourse_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecentlyViewedCourse" ADD CONSTRAINT "RecentlyViewedCourse_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourseWishlist" ADD CONSTRAINT "CourseWishlist_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourseWishlist" ADD CONSTRAINT "CourseWishlist_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrackCourse" ADD CONSTRAINT "TrackCourse_trackId_fkey" FOREIGN KEY ("trackId") REFERENCES "LearningTrack"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrackCourse" ADD CONSTRAINT "TrackCourse_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Workspace" ADD CONSTRAINT "Workspace_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Folder" ADD CONSTRAINT "Folder_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Folder" ADD CONSTRAINT "Folder_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Folder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Asset" ADD CONSTRAINT "Asset_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssetPlacement" ADD CONSTRAINT "AssetPlacement_folderId_fkey" FOREIGN KEY ("folderId") REFERENCES "Folder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssetPlacement" ADD CONSTRAINT "AssetPlacement_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourseAssociation" ADD CONSTRAINT "CourseAssociation_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourseAssociation" ADD CONSTRAINT "CourseAssociation_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LectureAssociation" ADD CONSTRAINT "LectureAssociation_lectureId_fkey" FOREIGN KEY ("lectureId") REFERENCES "Lecture"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LectureAssociation" ADD CONSTRAINT "LectureAssociation_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssetVersion" ADD CONSTRAINT "AssetVersion_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkspaceUploadJob" ADD CONSTRAINT "WorkspaceUploadJob_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkspaceUploadJob" ADD CONSTRAINT "WorkspaceUploadJob_targetFolderId_fkey" FOREIGN KEY ("targetFolderId") REFERENCES "Folder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkspaceUploadJob" ADD CONSTRAINT "WorkspaceUploadJob_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkspaceAuditEvent" ADD CONSTRAINT "WorkspaceAuditEvent_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DesktopAuthCode" ADD CONSTRAINT "DesktopAuthCode_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DesktopDevice" ADD CONSTRAINT "DesktopDevice_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MfaEmailCode" ADD CONSTRAINT "MfaEmailCode_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentReconciliationBatch" ADD CONSTRAINT "PaymentReconciliationBatch_bankAccountId_fkey" FOREIGN KEY ("bankAccountId") REFERENCES "BankAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentReconciliationBatch" ADD CONSTRAINT "PaymentReconciliationBatch_uploadedByUserId_fkey" FOREIGN KEY ("uploadedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentReconciliationLine" ADD CONSTRAINT "PaymentReconciliationLine_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "PaymentReconciliationBatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentReconciliationLine" ADD CONSTRAINT "PaymentReconciliationLine_suggestedOrderId_fkey" FOREIGN KEY ("suggestedOrderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentDeadLetterJob" ADD CONSTRAINT "PaymentDeadLetterJob_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentDeadLetterJob" ADD CONSTRAINT "PaymentDeadLetterJob_paymentAttemptId_fkey" FOREIGN KEY ("paymentAttemptId") REFERENCES "PaymentAttempt"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentDeadLetterJob" ADD CONSTRAINT "PaymentDeadLetterJob_webhookEventId_fkey" FOREIGN KEY ("webhookEventId") REFERENCES "PaymentWebhookEvent"("id") ON DELETE SET NULL ON UPDATE CASCADE;

