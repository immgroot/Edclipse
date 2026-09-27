import { NextResponse } from "next/server";
import { getAuthoritativeSiteSettings } from "@/lib/site-settings";

export const dynamic = "force-dynamic";

export async function GET() {
  const settings = await getAuthoritativeSiteSettings();
  return NextResponse.json(settings);
}
