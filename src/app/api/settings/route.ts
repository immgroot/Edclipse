import { NextResponse } from "next/server";
import { getAuthoritativeSiteSettings } from "@/lib/site-settings";
import { getPublicFeaturesMap } from "@/lib/features/service";

export const dynamic = "force-dynamic";

export async function GET() {
  const [settings, features] = await Promise.all([
    getAuthoritativeSiteSettings(),
    getPublicFeaturesMap(),
  ]);

  return NextResponse.json({
    ...settings,
    features,
  });
}
