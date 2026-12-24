import mongoose from "mongoose";
import { withLocalFallback } from "../lib/localDb";

const videoJobSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    sourceType: {
      type: String,
      enum: ["upload", "local", "youtube"],
      required: true,
    },
    sourceValue: {
      type: String,
      required: true,
      trim: true,
    },
    chunkDuration: {
      type: Number,
      required: true,
      min: 1,
    },
    status: {
      type: String,
      enum: ["queued", "processing", "completed", "failed", "cancelled"],
      default: "queued",
      index: true,
    },
    progress: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
    },
    errorMessage: {
      type: String,
      trim: true,
    },
    completedAt: Date,
  },
  { timestamps: true }
);

const VideoJobModel = mongoose.models.VideoJob || mongoose.model("VideoJob", videoJobSchema);

export default withLocalFallback(VideoJobModel, {
  collection: "videojobs",
  applyDefaults: (doc) => ({
    ...doc,
    status: doc.status || "queued",
    progress: doc.progress ?? 0,
  }),
});
