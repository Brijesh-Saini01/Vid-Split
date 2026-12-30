import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { connectDB } from "../../../../lib/db";
import {
  getCurrentUser,
  handleAuthError,
  setAuthCookie,
  signToken,
} from "../../../../lib/auth";
import { validateProfileUpdate } from "../../../../lib/validators";
import User from "../../../../models/User";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function serializeUser(user, hasPasswordOverride) {
  return {
    id: user._id,
    name: user.name,
    email: user.email,
    phone: user.phone || "",
    bio: user.bio || "",
    location: user.location || "",
    socialHandle: user.socialHandle || "",
    role: user.role || "user",
    authProvider: user.authProvider || "local",
    avatar: user.avatar || "",
    hasPassword:
      typeof hasPasswordOverride === "boolean"
        ? hasPasswordOverride
        : Boolean(user.passwordHash),
    createdAt: user.createdAt || null,
    settings: {
      defaultClipDuration: user.settings?.defaultClipDuration ?? 30,
      preferredSourceType: user.settings?.preferredSourceType || "upload",
      preferredQuality: user.settings?.preferredQuality || "best",
      autoPlaySequence: Boolean(user.settings?.autoPlaySequence),
      preferredTheme: user.settings?.preferredTheme || "dark",
    },
  };
}

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ user: null }, { status: 401 });

  let hasPassword = false;
  try {
    await connectDB();
    const authRecord = await User.findById(user._id).select("+passwordHash").lean();
    hasPassword = Boolean(authRecord?.passwordHash);
  } catch {
    hasPassword = Boolean(user.passwordHash);
  }

  return NextResponse.json(
    { user: serializeUser(user, hasPassword) },
    { headers: { "Cache-Control": "private, no-store" } }
  );
}

async function handleProfileUpdate(request) {
  const currentUser = await getCurrentUser();
  if (!currentUser) {
    return NextResponse.json({ message: "Authentication required" }, { status: 401 });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: "Invalid JSON request body" }, { status: 400 });
  }

  try {
    const { error, value } = validateProfileUpdate(body);
    if (error) {
      return NextResponse.json({ message: error }, { status: 400 });
    }

    await connectDB();
    const user = await User.findById(currentUser._id).select("+passwordHash +tokenVersion");
    if (!user) {
      return NextResponse.json({ message: "User account not found" }, { status: 404 });
    }

    if (value.email && value.email !== user.email) {
      const existing = await User.findOne({ email: value.email });
      if (existing && String(existing._id) !== String(user._id)) {
        return NextResponse.json({ message: "Email is already registered" }, { status: 409 });
      }
      user.email = value.email;
    }

    if (value.name !== undefined) user.name = value.name;
    if (value.phone !== undefined) user.phone = value.phone;
    if (value.bio !== undefined) user.bio = value.bio;
    if (value.location !== undefined) user.location = value.location;
    if (value.socialHandle !== undefined) user.socialHandle = value.socialHandle;

    if (value.settings) {
      user.settings = {
        defaultClipDuration: user.settings?.defaultClipDuration ?? 30,
        preferredSourceType: user.settings?.preferredSourceType || "upload",
        preferredQuality: user.settings?.preferredQuality || "best",
        autoPlaySequence: Boolean(user.settings?.autoPlaySequence),
        preferredTheme: user.settings?.preferredTheme || "dark",
        ...value.settings,
      };
    }

    if (value.newPassword) {
      if (user.passwordHash) {
        if (!value.currentPassword) {
          return NextResponse.json(
            { message: "Current password is required to set a new password" },
            { status: 400 }
          );
        }
        const isMatch = await bcrypt.compare(value.currentPassword, user.passwordHash);
        if (!isMatch) {
          return NextResponse.json({ message: "Current password is incorrect" }, { status: 400 });
        }
      }
      user.passwordHash = await bcrypt.hash(value.newPassword, 12);
    }

    await user.save();

    const token = signToken(user);
    const response = NextResponse.json({
      message: value.newPassword ? "Profile and password updated" : "Profile updated successfully",
      token,
      user: serializeUser(user),
    });
    setAuthCookie(response, token, request);
    return response;
  } catch (err) {
    return handleAuthError(err, "Could not update profile");
  }
}

export async function PATCH(request) {
  return handleProfileUpdate(request);
}

export async function PUT(request) {
  return handleProfileUpdate(request);
}
