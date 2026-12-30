import mongoose from "mongoose";
import { withLocalFallback } from "../lib/localDb";

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    phone: {
      type: String,
      trim: true,
    },
    bio: {
      type: String,
      trim: true,
      maxlength: 280,
    },
    location: {
      type: String,
      trim: true,
      maxlength: 120,
    },
    socialHandle: {
      type: String,
      trim: true,
      maxlength: 80,
    },
    passwordHash: {
      type: String,
      required: false,
      default: "",
      select: false,
    },
    resetPasswordToken: {
      type: String,
      default: undefined,
      select: false,
      index: true,
      sparse: true,
    },
    resetPasswordExpires: {
      type: Date,
      default: undefined,
      select: false,
    },
    tokenVersion: {
      type: Number,
      default: 0,
      select: false,
    },
    authProvider: {
      type: String,
      enum: ["local", "google", "facebook"],
      default: "local",
    },
    googleId: {
      type: String,
      trim: true,
      default: "",
    },
    facebookId: {
      type: String,
      trim: true,
      default: "",
    },
    avatar: {
      type: String,
      trim: true,
      default: "",
    },
    role: {
      type: String,
      enum: ["user", "admin"],
      default: "user",
    },
    settings: {
      defaultClipDuration: {
        type: Number,
        default: 30,
        min: 1,
      },
      preferredSourceType: {
        type: String,
        enum: ["upload", "local", "youtube"],
        default: "upload",
      },
      preferredQuality: {
        type: String,
        enum: ["best", "1080p", "720p", "480p"],
        default: "best",
      },
      autoPlaySequence: {
        type: Boolean,
        default: false,
      },
      preferredTheme: {
        type: String,
        enum: ["light", "dark", "ocean", "violet", "sunset", "emerald"],
        default: "dark",
      },
    },
  },
  { timestamps: true }
);

const UserModel = mongoose.models.User || mongoose.model("User", userSchema);

export default withLocalFallback(UserModel, {
  collection: "users",
  hiddenFields: ["passwordHash", "resetPasswordToken", "resetPasswordExpires", "tokenVersion"],
  uniqueFields: ["email"],
  applyDefaults: (doc) => ({
    ...doc,
    name: typeof doc.name === "string" ? doc.name.trim() : doc.name,
    email: typeof doc.email === "string" ? doc.email.trim().toLowerCase() : doc.email,
    phone: typeof doc.phone === "string" ? doc.phone.trim() : doc.phone,
    authProvider: doc.authProvider || "local",
    googleId: typeof doc.googleId === "string" ? doc.googleId.trim() : "",
    facebookId: typeof doc.facebookId === "string" ? doc.facebookId.trim() : "",
    avatar: typeof doc.avatar === "string" ? doc.avatar.trim() : "",
    role: doc.role || "user",
    bio: typeof doc.bio === "string" ? doc.bio.trim() : "",
    location: typeof doc.location === "string" ? doc.location.trim() : "",
    socialHandle: typeof doc.socialHandle === "string" ? doc.socialHandle.trim() : "",
    settings: {
      defaultClipDuration: doc.settings?.defaultClipDuration ?? 30,
      preferredSourceType: doc.settings?.preferredSourceType || "upload",
      preferredQuality: doc.settings?.preferredQuality || "best",
      autoPlaySequence: Boolean(doc.settings?.autoPlaySequence),
      preferredTheme: doc.settings?.preferredTheme || "dark",
    },
  }),
});
