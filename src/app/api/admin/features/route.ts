import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaffCapability40 } from "@/lib/permissions/service-4-0";
import {
  ensureDefaultFeatures,
  setFeatureGlobal,
  emergencyKillFeature,
  setUserFeatureOverride,
} from "@/lib/features/service";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const auth = await requireStaffCapability40("system.features.view");
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    // Ensure system has seeded default features
    await ensureDefaultFeatures();

    const features = await prisma.featureDefinition.findMany({
      orderBy: { name: "asc" },
      include: {
        overrides: {
          include: {
            user: {
              select: { id: true, name: true, email: true },
            },
          },
        },
      },
    });

    return NextResponse.json({
      success: true,
      features: features.map((f) => ({
        id: f.key,
        key: f.key,
        name: f.name,
        description: f.description,
        category: f.key.split(".")[0]?.toUpperCase() || "GENERAL",
        globalEnabled: f.enabled,
        killSwitchActive: f.isKillSwitch,
        killReason: f.killReason,
        betaAccessOnly: false,
        overrides: f.overrides,
      })),
    });
  } catch (err: any) {
    console.error("[Get Feature Definitions Error]:", err);
    return NextResponse.json({ error: "Failed to load features" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const { action, key, enabled, killActive, reason, userId, overrideEnabled } = body;

    const requiredCap =
      action === "KILL_SWITCH"
        ? "system.features.kill_switch"
        : action === "SET_USER_OVERRIDE"
        ? "system.features.canary_cohorts.manage"
        : "system.features.toggle";

    const auth = await requireStaffCapability40(requiredCap);
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    if (!key) {
      return NextResponse.json({ error: "Feature key is required" }, { status: 400 });
    }

    // 1. Toggle Global Feature
    if (action === "SET_GLOBAL") {
      const updated = await setFeatureGlobal(key, Boolean(enabled), auth.user.id);
      return NextResponse.json({
        success: true,
        message: `Feature ${key} global state updated.`,
        feature: updated,
      });
    }

    // 2. Emergency Kill Switch
    if (action === "KILL_SWITCH") {
      const updated = await emergencyKillFeature(
        key,
        Boolean(killActive),
        reason || "Emergency kill switch triggered by administrator",
        auth.user.id
      );
      return NextResponse.json({
        success: true,
        message: killActive
          ? `EMERGENCY KILL SWITCH ENGAGED for ${key}!`
          : `Emergency kill switch disengaged for ${key}.`,
        feature: updated,
      });
    }

    // 3. User Override
    if (action === "SET_USER_OVERRIDE") {
      if (!userId) {
        return NextResponse.json({ error: "User ID is required for user override" }, { status: 400 });
      }

      await setUserFeatureOverride(key, userId, overrideEnabled, auth.user.id);
      return NextResponse.json({
        success: true,
        message: `User feature override updated for ${key}.`,
      });
    }

    return NextResponse.json({ error: "Invalid feature action" }, { status: 400 });
  } catch (err: any) {
    console.error("[Update Feature Error]:", err);
    return NextResponse.json({ error: "Failed to update feature definition" }, { status: 500 });
  }
}
