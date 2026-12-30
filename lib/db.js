import mongoose from "mongoose";
import { isLocalDbActive, setLocalDbActive } from "./localDb";

let cached = global.mongoose;

if (!cached) {
  cached = global.mongoose = { conn: null, promise: null, mode: null };
}

function isUnreachableMongoError(err) {
  const msg = err?.message || "";
  return (
    err?.name === "MongooseServerSelectionError" ||
    err?.name === "MongoNetworkError" ||
    msg.includes("querySrv") ||
    msg.includes("ENOTFOUND") ||
    msg.includes("ECONNREFUSED") ||
    msg.includes("ETIMEDOUT")
  );
}

export async function connectDB() {
  if (cached.mode === "local" || isLocalDbActive()) {
    return null;
  }

  const MONGODB_URI = process.env.MONGODB_URI;
  const allowFallback =
    process.env.DISABLE_LOCAL_DB_FALLBACK !== "true" &&
    !process.env.VERCEL &&
    !process.env.RENDER;

  if (!MONGODB_URI) {
    if (!allowFallback) {
      throw new Error("MONGODB_URI is missing. Configure it in .env.local or Vercel Environment Variables.");
    }
    cached.mode = "local";
    setLocalDbActive("MONGODB_URI is missing");
    return null;
  }

  if (cached.conn) return cached.conn;

  if (!cached.promise) {
    cached.promise = mongoose.connect(MONGODB_URI, {
      bufferCommands: false,
      dbName: process.env.MONGODB_DB || undefined,
      serverSelectionTimeoutMS: 5000,
    });
  }

  try {
    cached.conn = await cached.promise;
    cached.mode = "mongo";
  } catch (err) {
    // Reset cached promise so subsequent requests can retry after transient failures.
    cached.promise = null;
    if (allowFallback && isUnreachableMongoError(err)) {
      cached.mode = "local";
      setLocalDbActive(err.message);
      return null;
    }
    throw err;
  }

  return cached.conn;
}
