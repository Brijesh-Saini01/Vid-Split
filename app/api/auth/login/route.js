import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { connectDB } from "../../../../lib/db";
import { handleAuthError, setAuthCookie, signToken } from "../../../../lib/auth";
import { validateLogin } from "../../../../lib/validators";
import User from "../../../../models/User";

export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: "Invalid JSON request body" }, { status: 400 });
  }

  try {
    const { error, value } = validateLogin(body);
    if (error) return NextResponse.json({ message: error }, { status: 400 });

    await connectDB();
    const user = await User.findOne({ email: value.email }).select("+passwordHash +tokenVersion");
    if (!user) return NextResponse.json({ message: "Invalid email or password" }, { status: 401 });

    if (!user.passwordHash) {
      const providerLabel = user.authProvider === "facebook" ? "Facebook" : "Google";
      return NextResponse.json(
        {
          message: `This account signs in with ${providerLabel}. Please use Continue with ${providerLabel}.`,
        },
        { status: 400 }
      );
    }

    const isMatch = await bcrypt.compare(value.password, user.passwordHash);
    if (!isMatch) return NextResponse.json({ message: "Invalid email or password" }, { status: 401 });

    const token = signToken(user);
    const response = NextResponse.json({
      message: "Logged in successfully",
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        settings: user.settings,
      },
    });

    setAuthCookie(response, token, request);
    return response;
  } catch (err) {
    return handleAuthError(err, "Login failed");
  }
}
