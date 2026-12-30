import { NextResponse } from "next/server";
import { connectDB } from "../../../lib/db";
import { requireUser } from "../../../lib/auth";
import Clip from "../../../models/Clip";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const { error, user } = await requireUser();
  if (error) return error;

  await connectDB();
  const clips = await Clip.find({ user: user._id })
    .sort({ createdAt: -1 })
    .populate("videoJob", "title sourceType status createdAt")
    .lean();

  return NextResponse.json(
    { clips },
    {
      headers: {
        "Cache-Control": "private, no-store, no-cache, must-revalidate",
      },
    }
  );
}
