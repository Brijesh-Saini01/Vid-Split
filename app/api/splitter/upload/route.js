import { NextResponse } from "next/server";
import { requireUser } from "../../../../lib/auth";
import {
  abortUploadSession,
  completeUploadSession,
  createUploadSession,
  writeUploadChunk,
} from "../../../../lib/splitter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_CHUNK_BYTES = 16 * 1024 * 1024;

function errorResponse(err, fallbackMessage) {
  const status = Number.isInteger(err?.status) && err.status >= 400 && err.status < 600 ? err.status : 500;
  return NextResponse.json({ message: err?.message || fallbackMessage }, { status });
}

export async function POST(request) {
  const { error } = await requireUser();
  if (error) return error;

  try {
    const contentType = (request.headers.get("content-type") || "").toLowerCase();
    const { searchParams } = new URL(request.url);
    const uploadIdParam = searchParams.get("uploadId");

    if (contentType.includes("application/octet-stream") || (uploadIdParam && !contentType.includes("application/json"))) {
      const uploadId = String(uploadIdParam || "").trim();
      const offsetParam = searchParams.get("offset");
      if (!uploadId || offsetParam === null) {
        return NextResponse.json({ message: "Missing uploadId or offset." }, { status: 400 });
      }

      const contentLength = Number(request.headers.get("content-length") || 0);
      if (Number.isFinite(contentLength) && contentLength > MAX_CHUNK_BYTES) {
        return NextResponse.json({ message: "Upload chunk exceeds maximum allowed size." }, { status: 413 });
      }

      const arrayBuffer = await request.arrayBuffer();
      if (arrayBuffer.byteLength > MAX_CHUNK_BYTES) {
        return NextResponse.json({ message: "Upload chunk exceeds maximum allowed size." }, { status: 413 });
      }

      const result = await writeUploadChunk({
        uploadId,
        offset: Number(offsetParam),
        buffer: Buffer.from(arrayBuffer),
      });

      return NextResponse.json(result, { status: 200 });
    }

    const body = await request.json();
    const action = String(body?.action || "").trim();

    if (action === "init") {
      const session = await createUploadSession({
        fileName: body.fileName,
        fileSize: body.fileSize,
        title: body.title,
        chunkDuration: body.chunkDuration,
      });
      return NextResponse.json(session, { status: 201 });
    }

    if (action === "complete") {
      const uploadId = String(body?.uploadId || "").trim();
      if (!uploadId) {
        return NextResponse.json({ message: "uploadId is required." }, { status: 400 });
      }
      const task = await completeUploadSession(uploadId);
      return NextResponse.json(
        {
          taskId: task.taskId,
          folderName: task.folderName,
          outputDir: task.outputDir,
          status: task.status,
        },
        { status: 202 }
      );
    }

    return NextResponse.json({ message: "Unsupported upload action." }, { status: 400 });
  } catch (err) {
    return errorResponse(err, "Video upload failed.");
  }
}

export async function DELETE(request) {
  const { error } = await requireUser();
  if (error) return error;

  try {
    const { searchParams } = new URL(request.url);
    const uploadId = String(searchParams.get("uploadId") || "").trim();
    if (!uploadId) {
      return NextResponse.json({ message: "uploadId is required." }, { status: 400 });
    }
    const aborted = await abortUploadSession(uploadId);
    return NextResponse.json({ aborted }, { status: 200 });
  } catch (err) {
    return errorResponse(err, "Could not cancel upload.");
  }
}
