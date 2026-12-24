import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "../../../../../lib/db";
import { requireUser } from "../../../../../lib/auth";
import { DOWNLOADS_ROOT, LEGACY_DOWNLOADS_ROOT } from "../../../../../lib/downloader";
import DownloadHistory from "../../../../../models/DownloadHistory";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CONTENT_TYPES = {
  ".mp3": "audio/mpeg",
  ".m4a": "audio/mp4",
  ".aac": "audio/aac",
  ".ogg": "audio/ogg",
  ".opus": "audio/opus",
  ".wav": "audio/wav",
  ".mp4": "video/mp4",
  ".m4v": "video/mp4",
  ".mov": "video/quicktime",
  ".webm": "video/webm",
  ".mkv": "video/x-matroska",
};

function getContentType(fileName, fallbackFormat) {
  const ext = path.extname(fileName || "").toLowerCase();
  if (CONTENT_TYPES[ext]) return CONTENT_TYPES[ext];
  return fallbackFormat === "mp3" ? "audio/mpeg" : "video/mp4";
}

function buildContentDisposition(fileName) {
  const baseName = path.basename(fileName || "vidsplit-download");
  const asciiFallback = baseName.replace(/["\\\r\n]/g, "").replace(/[^\x20-\x7E]/g, "_") || "vidsplit-download";
  return `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encodeURIComponent(baseName)}`;
}

export async function GET(request, { params }) {
  const { error, user } = await requireUser();
  if (error) return error;

  try {
    if (!mongoose.Types.ObjectId.isValid(params.id)) {
      return NextResponse.json({ message: "Invalid download id" }, { status: 400 });
    }

    await connectDB();
    const item = await DownloadHistory.findOne({
      _id: params.id,
      user: user._id,
      status: { $in: ["completed", "failed"] },
    });

    if (!item) {
      return NextResponse.json({ message: "Download item not found" }, { status: 404 });
    }

    const { searchParams } = new URL(request.url);
    const indexParam = searchParams.get("index");
    let targetPath = item.outputPath;
    let targetFileName = item.outputFileName;

    if (indexParam !== null) {
      const idx = Number(indexParam);
      if (!Number.isInteger(idx) || idx < 0 || !Array.isArray(item.files) || !item.files[idx]) {
        return NextResponse.json({ message: "Requested playlist file was not found" }, { status: 404 });
      }
      targetPath = item.files[idx].filePath;
      targetFileName = item.files[idx].name;
    }

    if (!targetPath || !targetFileName) {
      return NextResponse.json({ message: "Download file is not ready" }, { status: 404 });
    }

    const allowedRoots = [path.resolve(DOWNLOADS_ROOT), path.resolve(LEGACY_DOWNLOADS_ROOT)];
    const filePath = path.resolve(targetPath);

    if (!allowedRoots.some((root) => filePath.startsWith(`${root}${path.sep}`))) {
      return NextResponse.json({ message: "Invalid download path" }, { status: 400 });
    }

    const stat = await fsp.stat(filePath).catch(() => null);
    if (!stat || !stat.isFile()) {
      return NextResponse.json({ message: "Downloaded file was not found on disk" }, { status: 404 });
    }

    const baseHeaders = {
      "Content-Type": getContentType(targetFileName, item.format),
      "Content-Disposition": buildContentDisposition(targetFileName),
      "Accept-Ranges": "bytes",
      "Cache-Control": "private, no-store",
    };

    const range = request.headers.get("range");
    if (range) {
      const match = /^bytes=(\d+)-(\d*)$/.exec(range);
      if (!match) {
        return new NextResponse(null, { status: 416 });
      }
      const start = Number(match[1]);
      const end = match[2] ? Math.min(Number(match[2]), stat.size - 1) : stat.size - 1;
      if (start >= stat.size || start > end) {
        return new NextResponse(null, { status: 416 });
      }

      const stream = Readable.toWeb(fs.createReadStream(filePath, { start, end }));
      return new NextResponse(stream, {
        status: 206,
        headers: {
          ...baseHeaders,
          "Content-Range": `bytes ${start}-${end}/${stat.size}`,
          "Content-Length": String(end - start + 1),
        },
      });
    }

    const stream = Readable.toWeb(fs.createReadStream(filePath));
    return new NextResponse(stream, {
      status: 200,
      headers: {
        ...baseHeaders,
        "Content-Length": String(stat.size),
      },
    });
  } catch (err) {
    return NextResponse.json(
      { message: err.message || "Could not stream download file" },
      { status: 500 }
    );
  }
}
