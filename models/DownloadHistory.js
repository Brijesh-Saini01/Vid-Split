import mongoose from "mongoose";
import { withLocalFallback } from "../lib/localDb";

const downloadHistorySchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    platform: {
      type: String,
      enum: ["youtube", "instagram", "facebook"],
      required: true,
      index: true,
    },
    url: {
      type: String,
      required: true,
      trim: true,
    },
    title: {
      type: String,
      trim: true,
    },
    thumbnail: {
      type: String,
      trim: true,
    },
    duration: Number,
    quality: {
      type: String,
      default: "best",
    },
    format: {
      type: String,
      enum: ["mp4", "mp3"],
      default: "mp4",
    },
    status: {
      type: String,
      enum: ["info", "queued", "processing", "completed", "failed"],
      default: "queued",
      index: true,
    },
    outputFileName: {
      type: String,
      trim: true,
    },
    outputPath: {
      type: String,
      trim: true,
    },
    downloadUrl: {
      type: String,
      trim: true,
    },
    files: [
      {
        name: {
          type: String,
          trim: true,
        },
        filePath: {
          type: String,
          trim: true,
        },
        downloadUrl: {
          type: String,
          trim: true,
        },
        size: Number,
      },
    ],
    completedItems: {
      type: Number,
      default: 0,
    },
    skippedItems: {
      type: Number,
      default: 0,
    },
    totalItems: {
      type: Number,
      default: 1,
    },
    progress: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
    },
    progressText: {
      type: String,
      trim: true,
    },
    currentVideoTitle: {
      type: String,
      trim: true,
    },
    itemStatuses: [
      {
        index: Number,
        title: {
          type: String,
          trim: true,
        },
        status: {
          type: String,
          enum: ["pending", "downloading", "downloaded", "failed"],
          default: "pending",
        },
        progress: {
          type: Number,
          default: 0,
        },
        downloadUrl: {
          type: String,
          trim: true,
        },
        fileName: {
          type: String,
          trim: true,
        },
        error: {
          type: String,
          trim: true,
        },
      },
    ],
    errorMessage: {
      type: String,
      trim: true,
    },
  },
  { timestamps: true }
);

const DownloadHistoryModel =
  mongoose.models.DownloadHistory ||
  mongoose.model("DownloadHistory", downloadHistorySchema);

export default withLocalFallback(DownloadHistoryModel, {
  collection: "downloadhistories",
  applyDefaults: (doc) => ({
    ...doc,
    quality: doc.quality || "best",
    format: doc.format || "mp4",
    status: doc.status || "queued",
    files: Array.isArray(doc.files) ? doc.files : [],
    completedItems: doc.completedItems ?? 0,
    skippedItems: doc.skippedItems ?? 0,
    totalItems: doc.totalItems ?? 1,
    progress: doc.progress ?? 0,
    progressText: doc.progressText || "",
    currentVideoTitle: doc.currentVideoTitle || "",
    itemStatuses: Array.isArray(doc.itemStatuses) ? doc.itemStatuses : [],
  }),
});
