import { NextResponse } from "next/server";
import { connectDB } from "./db";
import { getCurrentUser, requireUser } from "./auth";
import {
  clearDownloadController,
  clearLiveDownloadProgress,
  downloadMedia,
  fetchMediaInfo,
  registerDownloadController,
  setLiveDownloadProgress,
} from "./downloader";
import DownloadHistory from "../models/DownloadHistory";

export function createDownloadHandlers(platform) {
  return {
    async GET(request) {
      try {
        const { searchParams } = new URL(request.url);
        const url = String(searchParams.get("url") || "").trim();
        const mode = String(searchParams.get("mode") || "auto").trim();
        if (!url) return NextResponse.json({ message: "URL is required" }, { status: 400 });

        const user = await getCurrentUser();
        const info = await fetchMediaInfo(platform, url, user?._id, mode);
        return NextResponse.json({ info });
      } catch (err) {
        return NextResponse.json(
          { message: err.message || "Could not fetch media info" },
          { status: 500 }
        );
      }
    },

    async POST(request) {
      const { error, user } = await requireUser();
      if (error) return error;

      let body;
      try {
        body = await request.json();
      } catch {
        return NextResponse.json({ message: "Invalid JSON request body" }, { status: 400 });
      }

      try {
        const url = String(body.url || "").trim();
        const quality = String(body.quality || "best");
        const format = String(body.format || "mp4");
        const mode = String(body.mode || "auto").trim();
        const selectedIndices = Array.isArray(body.selectedIndices)
          ? body.selectedIndices.map(Number).filter((n) => Number.isInteger(n) && n >= 1)
          : undefined;
        const prefetchedInfo =
          body.prefetchedInfo && typeof body.prefetchedInfo === "object"
            ? body.prefetchedInfo
            : null;

        if (!url) return NextResponse.json({ message: "URL is required" }, { status: 400 });
        if (!["mp4", "mp3"].includes(format)) {
          return NextResponse.json({ message: "Format must be mp4 or mp3" }, { status: 400 });
        }

        const initialItems =
          prefetchedInfo?.isPlaylist && Array.isArray(prefetchedInfo.playlistItems)
            ? (selectedIndices?.length
                ? prefetchedInfo.playlistItems.filter((item) => selectedIndices.includes(item.index))
                : prefetchedInfo.playlistItems
              ).map((item, idx) => ({
                index: item.index,
                title: item.title || `Video #${item.index}`,
                status: idx === 0 ? "downloading" : "pending",
                progress: 0,
              }))
            : [
                {
                  index: 1,
                  title: prefetchedInfo?.title || "Video",
                  status: "downloading",
                  progress: 0,
                },
              ];

        await connectDB();
        const history = await DownloadHistory.create({
          user: user._id,
          platform,
          url,
          title: prefetchedInfo?.title || "",
          thumbnail: prefetchedInfo?.thumbnail || "",
          duration: prefetchedInfo?.duration || 0,
          quality,
          format,
          status: "processing",
          progress: 5,
          progressText: `Starting download (${initialItems.length} item${initialItems.length === 1 ? "" : "s"})...`,
          currentVideoTitle: initialItems[0]?.title || "",
          totalItems: initialItems.length,
          itemStatuses: initialItems,
        });

        setLiveDownloadProgress(history._id, {
          status: "processing",
          progress: 5,
          progressText: history.progressText,
          currentVideoTitle: history.currentVideoTitle,
          totalItems: initialItems.length,
          itemStatuses: initialItems,
        });

        const abortController = new AbortController();
        registerDownloadController(history._id, abortController);

        (async () => {
          try {
            const result = await downloadMedia({
              platform,
              url,
              quality,
              format,
              userId: user._id,
              mode,
              selectedIndices,
              prefetchedInfo,
              signal: abortController.signal,
              onProgress: (patch) => {
                setLiveDownloadProgress(history._id, {
                  status: "processing",
                  ...patch,
                });
              },
            });

            const mappedFiles = (result.files || []).map((file, index) => ({
              ...file,
              downloadUrl: `/api/download/file/${history._id}?index=${index}`,
            }));

            const fileUrlByName = new Map(mappedFiles.map((f) => [f.name, f.downloadUrl]));
            const finalItemStatuses = (result.itemStatuses || []).map((item) => ({
              ...item,
              downloadUrl:
                item.status === "downloaded"
                  ? fileUrlByName.get(item.fileName) ||
                    (mappedFiles.length === 0 ? `/api/download/file/${history._id}` : item.downloadUrl)
                  : "",
            }));

            history.title = result.title;
            history.thumbnail = result.thumbnail;
            history.duration = result.duration;
            history.outputFileName = result.outputFileName;
            history.outputPath = result.outputPath;
            history.downloadUrl = `/api/download/file/${history._id}`;
            history.files = mappedFiles;
            history.totalItems = result.totalItems || finalItemStatuses.length || 1;
            history.itemStatuses = finalItemStatuses;
            history.completedItems =
              result.completedItems || (result.files?.length ? result.files.length : 1);
            history.skippedItems = result.skippedItems || 0;
            history.progress = 100;
            history.progressText = result.skippedItems
              ? `Downloaded ${history.completedItems}/${history.totalItems} (${result.skippedItems} not downloaded)`
              : `Downloaded ${history.completedItems}/${history.totalItems}`;
            history.currentVideoTitle = "";
            history.status = "completed";
            await history.save();
          } catch (err) {
            const live = err?.itemStatuses || initialItems;
            const mappedPartialFiles = (err?.files || []).map((file, index) => ({
              ...file,
              downloadUrl: `/api/download/file/${history._id}?index=${index}`,
            }));
            const partialUrlByName = new Map(mappedPartialFiles.map((f) => [f.name, f.downloadUrl]));
            const finalizedStatuses = live.map((item) => ({
              ...item,
              downloadUrl:
                item.status === "downloaded"
                  ? partialUrlByName.get(item.fileName) || item.downloadUrl || ""
                  : "",
            }));
            const downloadedCount = finalizedStatuses.filter((item) => item.status === "downloaded").length;
            const totalCount = err?.totalItems || finalizedStatuses.length || 1;
            history.title = err?.info?.title || history.title;
            history.thumbnail = err?.info?.thumbnail || history.thumbnail;
            history.duration = err?.info?.duration || history.duration;
            if (mappedPartialFiles.length > 0) {
              history.files = mappedPartialFiles;
              history.outputFileName = mappedPartialFiles[0].name;
              history.outputPath = mappedPartialFiles[0].filePath;
              history.downloadUrl = mappedPartialFiles[0].downloadUrl;
            }
            history.status = "failed";
            history.progress = Math.round((downloadedCount / Math.max(1, totalCount)) * 100);
            history.progressText = err?.isAborted
              ? `Stopped (${downloadedCount}/${totalCount} downloaded)`
              : `Not downloaded (${downloadedCount}/${totalCount})`;
            history.totalItems = totalCount;
            history.itemStatuses = finalizedStatuses;
            history.completedItems = downloadedCount;
            history.skippedItems = Math.max(0, totalCount - downloadedCount);
            history.errorMessage = err.message || "Download failed";
            await history.save();
          } finally {
            clearDownloadController(history._id);
            clearLiveDownloadProgress(history._id);
          }
        })();

        return NextResponse.json(
          {
            message: "Download started",
            download: history,
          },
          { status: 202 }
        );
      } catch (err) {
        return NextResponse.json({ message: err.message || "Download failed" }, { status: 500 });
      }
    },
  };
}
