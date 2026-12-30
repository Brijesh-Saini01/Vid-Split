import { NextResponse } from "next/server";
import { connectDB } from "../../../lib/db";
import { requireUser } from "../../../lib/auth";
import { validateVideoJob } from "../../../lib/validators";
import VideoJob from "../../../models/VideoJob";
import Clip from "../../../models/Clip";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const { error, user } = await requireUser();
  if (error) return error;

  await connectDB();
  const jobs = await VideoJob.find({ user: user._id }).sort({ createdAt: -1 }).lean();
  const jobIds = jobs.map((job) => job._id);
  const clips = await Clip.find({ user: user._id, videoJob: { $in: jobIds } })
    .sort({ sequence: 1, name: 1, createdAt: 1 })
    .lean();

  const clipsByJob = clips.reduce((acc, clip) => {
    const key = clip.videoJob.toString();
    acc[key] = acc[key] || [];
    acc[key].push(clip);
    return acc;
  }, {});

  for (const key of Object.keys(clipsByJob)) {
    clipsByJob[key].sort(
      (a, b) =>
        (a.sequence ?? Number.MAX_SAFE_INTEGER) - (b.sequence ?? Number.MAX_SAFE_INTEGER) ||
        String(a.name || "").localeCompare(String(b.name || ""), undefined, { numeric: true })
    );
  }

  return NextResponse.json(
    {
      jobs: jobs.map((job) => ({
        ...job,
        clips: clipsByJob[job._id.toString()] || [],
      })),
    },
    {
      headers: {
        "Cache-Control": "private, no-store, no-cache, must-revalidate",
      },
    }
  );
}

export async function POST(request) {
  const { error, user } = await requireUser();
  if (error) return error;

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: "Invalid JSON request body" }, { status: 400 });
  }

  try {
    const { error: validationError, value } = validateVideoJob(body);
    if (validationError) return NextResponse.json({ message: validationError }, { status: 400 });

    await connectDB();
    const job = await VideoJob.create({
      user: user._id,
      title: value.title,
      sourceType: value.sourceType,
      sourceValue: value.sourceValue,
      chunkDuration: value.chunkDuration,
      status: value.status,
      progress: value.status === "completed" ? 100 : 0,
      completedAt: value.status === "completed" ? new Date() : undefined,
    });

    const clips = await Clip.insertMany(
      value.clips.map((clip, index) => ({
        user: user._id,
        videoJob: job._id,
        sequence: clip.sequence ?? index + 1,
        name: clip.name,
        filePath: clip.filePath,
        publicUrl: clip.publicUrl,
        duration: clip.duration,
        sizeBytes: clip.sizeBytes,
      }))
    );

    return NextResponse.json({ message: "Video job saved", job, clips }, { status: 201 });
  } catch (err) {
    return NextResponse.json({ message: "Could not save video job", detail: err.message }, { status: 500 });
  }
}

export async function DELETE() {
  const { error, user } = await requireUser();
  if (error) return error;

  try {
    await connectDB();
    await Promise.all([
      Clip.deleteMany({ user: user._id }),
      VideoJob.deleteMany({ user: user._id }),
    ]);

    return NextResponse.json({ message: "Split video history cleared" });
  } catch (err) {
    return NextResponse.json(
      { message: "Could not clear split video history", detail: err.message },
      { status: 500 }
    );
  }
}
