import { NextResponse } from "next/server";
import { connectDB } from "../../../lib/db";
import { requireUser } from "../../../lib/auth";
import { abortDownloadById, getLiveDownloadProgress } from "../../../lib/downloader";
import DownloadHistory from "../../../models/DownloadHistory";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const noStoreHeaders = {
  "Cache-Control": "private, no-store, no-cache, must-revalidate",
};

function mergeLiveProgress(doc) {
  const live = getLiveDownloadProgress(doc._id);
  if (!live || doc.status === "completed" || doc.status === "failed") {
    return doc;
  }
  return {
    ...doc,
    ...live,
  };
}

export async function GET(request) {
  const { error, user } = await requireUser();
  if (error) return error;

  await connectDB();

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (id) {
    const doc = await DownloadHistory.findOne({ _id: id, user: user._id }).lean();
    if (!doc) {
      return NextResponse.json({ message: "Download not found" }, { status: 404, headers: noStoreHeaders });
    }
    return NextResponse.json({ download: mergeLiveProgress(doc) }, { headers: noStoreHeaders });
  }

  const downloads = await DownloadHistory.find({
    user: user._id,
    status: { $ne: "info" },
  })
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();

  return NextResponse.json(
    {
      downloads: downloads
        .filter((item) => item.status !== "info")
        .map(mergeLiveProgress),
    },
    { headers: noStoreHeaders }
  );
}

export async function POST(request) {
  const { error, user } = await requireUser();
  if (error) return error;

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: "Invalid JSON request body" }, { status: 400 });
  }

  const action = String(body?.action || "").trim();
  const id = String(body?.id || "").trim();
  if (action !== "stop" || !id) {
    return NextResponse.json({ message: "Unsupported action or missing download id" }, { status: 400 });
  }

  await connectDB();
  const doc = await DownloadHistory.findOne({ _id: id, user: user._id });
  if (!doc) {
    return NextResponse.json({ message: "Download not found" }, { status: 404 });
  }

  const aborted = abortDownloadById(id);
  if (!aborted && (doc.status === "processing" || doc.status === "queued")) {
    doc.status = "failed";
    doc.progressText = "Stopped by user";
    doc.errorMessage = "Download stopped by user.";
    await doc.save();
  }

  return NextResponse.json({ stopped: true, message: "Stopping download..." });
}

export async function DELETE(request) {
  const { error, user } = await requireUser();
  if (error) return error;

  try {
    await connectDB();
    const { searchParams } = new URL(request.url);
    const id = String(searchParams.get("id") || "").trim();

    if (id) {
      abortDownloadById(id);
      await DownloadHistory.deleteMany({ _id: id, user: user._id });
      return NextResponse.json({ message: "Download item removed" });
    }

    const activeItems = await DownloadHistory.find({
      user: user._id,
      status: { $in: ["processing", "queued"] },
    }).lean();
    for (const item of activeItems) {
      abortDownloadById(item._id);
    }

    await DownloadHistory.deleteMany({ user: user._id });
    return NextResponse.json({ message: "Download history cleared" });
  } catch (err) {
    return NextResponse.json(
      { message: "Could not clear download history", detail: err.message },
      { status: 500 }
    );
  }
}
