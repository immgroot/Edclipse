import React from "react";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth-server";
import { prisma } from "@/lib/db";
import { isPlatformStaffRole, SessionUser } from "@/lib/types";
import { resolveUserSubscription } from "@/lib/subscription-resolver";
import { HydratedUserAudienceContext } from "@/lib/audience-engine";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { DiscoveryStorefront } from "@/components/home/DiscoveryStorefront";
import { getAuthoritativeHomepageConfig } from "@/lib/homepage-config";

export const dynamic = "force-dynamic";

export default async function DiscoveryHomePage() {
  const session = await getSession();

  // 1. Account Status Check: Non-active students (PENDING, UNVERIFIED, SUSPENDED, REJECTED) redirected to /account-status
  if (session && !isPlatformStaffRole(session.role)) {
    if (session.status !== "ACTIVE") {
      redirect("/account-status");
    }
  }

  // 2. Unauthenticated Marketing Storefront for guest visitors
  if (!session) {
    const homepageConfig = await getAuthoritativeHomepageConfig();
    return (
      <div className="min-h-screen flex flex-col bg-[#09090b]">
        <Navbar user={null} />
        <main className="flex-1 max-w-[1536px] w-full mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 py-8">
          <DiscoveryStorefront user={null} config={homepageConfig} />
        </main>
        <Footer />
      </div>
    );
  }

  // 3. Hydrate server-authoritative subscription & profile context for authenticated students
  // Resolves actual database state before render to eliminate wrong-content flash
  const [subState, dbUser, enrollments] = await Promise.all([
    resolveUserSubscription(session.userId),
    prisma.user.findUnique({
      where: { id: session.userId },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        status: true,
        pricingRegion: true,
        trialStatus: true,
        trialUsed: true,
        trialExpiresAt: true,
      },
    }),
    prisma.enrollment.findMany({
      where: {
        userId: session.userId,
        status: "ACTIVE",
      },
      select: { courseId: true },
    }),
  ]);

  const enrolledCourseIds = enrollments.map((e) => e.courseId);

  const authoritativeUser: SessionUser & HydratedUserAudienceContext = {
    ...session,
    id: session.userId,
    userId: session.userId,
    email: dbUser?.email || session.email,
    name: dbUser?.name || session.name,
    role: session.role,
    status: (dbUser?.status as any) || session.status,
    isPlatformStaff: isPlatformStaffRole(session.role),
    hasActiveMembership: subState.hasActiveMembership,
    membershipTierId: subState.tierId,
    tierId: subState.tierId,
    tierSlug: subState.tierSlug,
    tierName: subState.tierName,
    allowanceRemaining: subState.allowance.remaining,
    pricingRegion: dbUser?.pricingRegion || null,
    trialStatus: dbUser?.trialStatus || "INACTIVE",
    trialUsed: dbUser?.trialUsed || false,
    accessibleCourseIds: enrolledCourseIds,
    enrolledCourseIds: enrolledCourseIds,
  };

  const homepageConfig = await getAuthoritativeHomepageConfig();

  return (
    <div className="min-h-screen flex flex-col bg-[#09090b]">
      <Navbar user={authoritativeUser} />
      <main className="flex-1 max-w-[1536px] w-full mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 py-8">
        <DiscoveryStorefront user={authoritativeUser} config={homepageConfig} />
      </main>
      <Footer />
    </div>
  );
}
