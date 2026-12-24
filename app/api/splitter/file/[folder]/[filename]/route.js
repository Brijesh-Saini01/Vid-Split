import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import { requireUser } from "../../../../../../lib/auth";
import { LEGACY_UPLOAD_ROOT, UPLOAD_ROOT } from "../../../../../../lib/splitter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function resolveExistingReelPath(folder, filename) {
  for (const root of [UPLOAD_ROOT, LEGACY_UPLOAD_ROOT]) {
    const rootResolved = path.resolve(root);
    const candidate = path.resolve(rootResolved, folder, filename);
    if (!candidate.startsWith(`${rootResolved}${path.sep}`)) {
      return { invalid: true, filePath: null, stat: null };
    }
    const stat = await fsp.stat(candidate).catch(() => null);
    if (stat && stat.isFile()) {
      return { invalid: false, filePath: candidate, stat };
    }
  }
  return { invalid: false, filePath: null, stat: null };
}

export async function GET(request, { params }) {
  const { error } = await requireUser();
  if (error) return error;

  try {
    const folder = decodeURIComponent(params.folder || "");
    const filename = decodeURIComponent(params.filename || "");

    if (!folder || !filename || folder.startsWith("_")) {
      return NextResponse.json({ message: "Invalid reel path" }, { status: 400 });
    }

    const { invalid, filePath, stat } = await resolveExistingReelPath(folder, filename);
    if (invalid) {
      return NextResponse.json({ message: "Invalid reel path" }, { status: 400 });
    }
    if (!filePath || !stat) {
      return NextResponse.json({ message: "Reel file not found" }, { status: 404 });
    }

    const { searchParams } = new URL(request.url);
    const isDownload = searchParams.get("download") === "1";
    const safeDownloadName = path.basename(filePath).replace(/"/g, "");
    const range = request.headers.get("range");

    const baseHeaders = {
      "Content-Type": "video/mp4",
      "Accept-Ranges": "bytes",
      "Cache-Control": "private, no-store",
      ...(isDownload ? { "Content-Disposition": `attachment; filename="${safeDownloadName}"` } : {}),
    };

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
    return NextResponse.json({ message: err.message || "Could not read reel file" }, { status: 500 });
  }
}
