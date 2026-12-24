import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { connectDB } from "../../../../lib/db";
import { handleAuthError, setAuthCookie, signToken } from "../../../../lib/auth";
import { validateRegister } from "../../../../lib/validators";
import User from "../../../../models/User";

export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: "Invalid JSON request body" }, { status: 400 });
  }

  try {
    const { error, value } = validateRegister(body);
    if (error) return NextResponse.json({ message: error }, { status: 400 });

    await connectDB();
    const existingUser = await User.findOne({ email: value.email });
    if (existingUser) {
      return NextResponse.json({ message: "Email is already registered" }, { status: 409 });
    }

    const passwordHash = await bcrypt.hash(value.password, 12);
    const user = await User.create({
      name: value.name,
      email: value.email,
      phone: value.phone,
      passwordHash,
      settings: {
        defaultClipDuration: value.defaultClipDuration,
      },
    });

    const token = signToken(user);
    const response = NextResponse.json({
      message: "Registered successfully",
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        settings: user.settings,
      },
    }, { status: 201 });

    setAuthCookie(response, token, request);
    return response;
  } catch (err) {
    return handleAuthError(err, "Registration failed");
  }
}
