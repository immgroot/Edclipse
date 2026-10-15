import { NextRequest } from "next/server";
import {
  GET as baseGet,
  POST as basePost,
  PUT as basePut,
  DELETE as baseDelete,
} from "@/app/api/admin/curriculum/lectures/[id]/subtitles/route";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return baseGet(req, { params });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return basePost(req, { params });
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return basePut(req, { params });
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return baseDelete(req, { params });
}
