import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { requireUser } from "../../../lib/auth";
import {
  getSplitTask,
  listUploadFolders,
  parseMultipartUpload,
  startSplitTask,
} from "../../../lib/splitter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const youtubeRegex = /^(https?:\/\/)?(www\.)?(youtube\.com|youtu\.be)\//i;

const noStoreHeaders = {
  "Cache-Control": "private, no-store, no-cache, must-revalidate",
};

export async function GET(request) {
  const { error } = await requireUser();
  if (error) return error;

  const { searchParams } = new URL(request.url);
  const taskId = searchParams.get("taskId");

  if (taskId) {
    const task = getSplitTask(taskId);
    if (!task) {
      return NextResponse.json({ message: "Split task not found" }, { status: 404, headers: noStoreHeaders });
    }
    return NextResponse.json({ task }, { headers: noStoreHeaders });
  }

  const folders = await listUploadFolders();
  return NextResponse.json({ folders }, { headers: noStoreHeaders });
}

export async function POST(request) {
  const { error } = await requireUser();
  if (error) return error;

  try {
    const contentType = request.headers.get("content-type") || "";

    if (contentType.toLowerCase().includes("multipart/form-data")) {
      const { fields, file } = await parseMultipartUpload(request);
      const title = String(fields.title || "").trim();
      const chunkDuration = Number(fields.chunkDuration || 30);

      if (!file) {
        return NextResponse.json({ message: "Select a video file to upload." }, { status: 400 });
      }
      if (!Number.isFinite(chunkDuration) || chunkDuration < 1) {
        await fsp.rm(file.sourcePath, { force: true }).catch(() => {});
        return NextResponse.json({ message: "Clip duration must be at least 1 second." }, { status: 400 });
      }

      const task = startSplitTask({
        mode: "upload",
        title: title || file.originalName.replace(/\.[^.]+$/, ""),
        sourcePath: file.sourcePath,
        chunkDuration,
        cleanupSource: true,
      });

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

    const body = await request.json();
    const mode = String(body.mode || "local").trim();
    const title = String(body.title || "").trim();
    const chunkDuration = Number(body.chunkDuration || 30);

    if (!Number.isFinite(chunkDuration) || chunkDuration < 1) {
      return NextResponse.json({ message: "Clip duration must be at least 1 second." }, { status: 400 });
    }

    if (mode === "local") {
      const rawPath = String(body.filePath || "").trim().replace(/^"(.*)"$/, "$1");
      if (!rawPath) {
        return NextResponse.json({ message: "Local file path is required." }, { status: 400 });
      }
      const resolvedPath = path.resolve(rawPath);
      if (!fs.existsSync(resolvedPath) || !fs.statSync(resolvedPath).isFile()) {
        return NextResponse.json({ message: "Local video file not found at that path." }, { status: 404 });
      }

      const task = startSplitTask({
        mode: "local",
        title: title || path.basename(resolvedPath, path.extname(resolvedPath)),
        sourcePath: resolvedPath,
        chunkDuration,
        cleanupSource: false,
      });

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

    if (mode === "youtube") {
      const url = String(body.url || "").trim();
      if (!youtubeRegex.test(url)) {
        return NextResponse.json({ message: "Paste a valid YouTube URL." }, { status: 400 });
      }

      const task = startSplitTask({
        mode: "youtube",
        title: title || "youtube-reels",
        youtubeUrl: url,
        chunkDuration,
        cleanupSource: true,
      });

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

    return NextResponse.json({ message: "Unsupported split mode." }, { status: 400 });
  } catch (err) {
    const status = Number.isInteger(err?.status) && err.status >= 400 && err.status < 600 ? err.status : 500;
    return NextResponse.json({ message: err.message || "Could not start video split." }, { status });
  }
}
