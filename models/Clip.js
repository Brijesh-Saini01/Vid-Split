import mongoose from "mongoose";
import { withLocalFallback } from "../lib/localDb";

const clipSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    videoJob: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "VideoJob",
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    filePath: {
      type: String,
      required: true,
      trim: true,
    },
    publicUrl: {
      type: String,
      trim: true,
    },
    duration: Number,
    sizeBytes: Number,
    sequence: Number,
  },
  { timestamps: true }
);

const ClipModel = mongoose.models.Clip || mongoose.model("Clip", clipSchema);

export default withLocalFallback(ClipModel, {
  collection: "clips",
  relations: {
    videoJob: "videojobs",
  },
});
