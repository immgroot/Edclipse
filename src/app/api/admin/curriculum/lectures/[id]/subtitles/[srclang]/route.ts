import { NextRequest } from "next/server";
import { GET as baseGet, PUT as basePut, DELETE as baseDelete } from "../route";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/curriculum/lectures/[id]/subtitles/[srclang]
 * Passes srclang directly to the base handler.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; srclang: string }> }
) {
  const { id, srclang } = await params;
  const url = new URL(req.url);
  url.searchParams.set("srclang", srclang);
  const newReq = new NextRequest(url.toString(), req);
  return baseGet(newReq, { params: Promise.resolve({ id }) });
}

/**
 * PUT /api/admin/curriculum/lectures/[id]/subtitles/[srclang]
 */
export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; srclang: string }> }
) {
  const { id, srclang } = await params;
  const url = new URL(req.url);
  url.searchParams.set("srclang", srclang);
  const newReq = new NextRequest(url.toString(), req);
  return basePut(newReq, { params: Promise.resolve({ id }) });
}

/**
 * DELETE /api/admin/curriculum/lectures/[id]/subtitles/[srclang]
 */
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; srclang: string }> }
) {
  const { id, srclang } = await params;
  const url = new URL(req.url);
  url.searchParams.set("srclang", srclang);
  const newReq = new NextRequest(url.toString(), req);
  return baseDelete(newReq, { params: Promise.resolve({ id }) });
}
