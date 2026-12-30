import { NextResponse } from "next/server";
import { connectDB } from "../../../lib/db";
import {
  createGmailTransporter,
  escapeHtml,
  getGmailConfig,
  sanitizeSmtpErrorMessage,
} from "../../../lib/mail";
import { checkRateLimit, getClientIp } from "../../../lib/rateLimit";
import { hasHeaderControlChars, validateContact } from "../../../lib/validators";
import ContactMessage from "../../../models/ContactMessage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 5;

export async function POST(request) {
  const clientIp = getClientIp(request);
  const limit = checkRateLimit({
    namespace: "contact",
    key: clientIp,
    windowMs: RATE_LIMIT_WINDOW_MS,
    maxRequests: RATE_LIMIT_MAX_REQUESTS,
  });
  if (!limit.allowed) {
    return NextResponse.json(
      {
        success: false,
        message: `Too many contact requests. Please wait ${limit.retryAfterSeconds} seconds before trying again.`,
      },
      {
        status: 429,
        headers: { "Retry-After": String(limit.retryAfterSeconds) },
      }
    );
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { success: false, message: "Invalid JSON request body." },
      { status: 400 }
    );
  }

  if (typeof body?.website === "string" && body.website.trim().length > 0) {
    return NextResponse.json(
      { success: false, message: "Invalid contact submission." },
      { status: 400 }
    );
  }

  const { error, value } = validateContact(body);
  if (error) {
    return NextResponse.json({ success: false, message: error }, { status: 400 });
  }

  const gmail = getGmailConfig();
  if (!gmail.configured) {
    return NextResponse.json(
      {
        success: false,
        message:
          "Gmail SMTP is not configured yet. Set valid GMAIL_USER, GMAIL_APP_PASSWORD, and CONTACT_EMAIL in .env.local.",
      },
      { status: 503 }
    );
  }

  const safeSubject = value.subject.replace(/[\r\n\0]+/g, " ").trim();
  if (
    hasHeaderControlChars(value.name) ||
    hasHeaderControlChars(value.email) ||
    hasHeaderControlChars(safeSubject)
  ) {
    return NextResponse.json(
      { success: false, message: "Invalid header characters in submission." },
      { status: 400 }
    );
  }

  const emailSubject = `VidSplit Contact Form - ${safeSubject}`;
  const escapedName = escapeHtml(value.name);
  const escapedEmail = escapeHtml(value.email);
  const escapedSubject = escapeHtml(safeSubject);
  const escapedMessage = escapeHtml(value.message).replace(/\r?\n/g, "<br />");
  const escapedPhone = value.phone ? escapeHtml(value.phone) : "";

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #0f172a; line-height: 1.6; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px;">
      <h2 style="margin: 0 0 16px; color: #0f172a; font-size: 20px;">New VidSplit Contact Message</h2>
      <p style="margin: 6px 0;"><strong>Name:</strong> ${escapedName}</p>
      <p style="margin: 6px 0;"><strong>Email:</strong> ${escapedEmail}</p>
      ${escapedPhone ? `<p style="margin: 6px 0;"><strong>Phone:</strong> ${escapedPhone}</p>` : ""}
      <p style="margin: 6px 0;"><strong>Subject:</strong> ${escapedSubject}</p>
      <hr style="border: 0; border-top: 1px solid #e2e8f0; margin: 16px 0;" />
      <p style="margin: 0 0 8px;"><strong>Message:</strong></p>
      <div style="padding: 14px; background: #f8fafc; border-radius: 8px; border: 1px solid #e2e8f0; color: #1e293b;">${escapedMessage}</div>
    </div>
  `.trim();

  const text = [
    `Name: ${value.name}`,
    `Email: ${value.email}`,
    ...(value.phone ? [`Phone: ${value.phone}`] : []),
    `Subject: ${safeSubject}`,
    "",
    "Message:",
    value.message,
  ].join("\n");

  try {
    const transporter = createGmailTransporter(gmail);

    const info = await transporter.sendMail({
      from: {
        name: "VidSplit Contact",
        address: gmail.user,
      },
      to: gmail.recipientEmail,
      replyTo: value.email,
      subject: emailSubject,
      text,
      html,
    });

    const acceptedList = Array.isArray(info?.accepted) ? info.accepted : [];
    if (!info?.messageId || acceptedList.length === 0) {
      console.error("[VidSplit Contact] Gmail SMTP rejected recipient:", info?.response || "");
      return NextResponse.json(
        {
          success: false,
          message: "Gmail SMTP did not accept the message for delivery.",
        },
        { status: 502 }
      );
    }

    let contactId = null;
    try {
      await connectDB();
      const saved = await ContactMessage.create(value);
      contactId = saved?._id || null;
    } catch (dbErr) {
      console.error("[VidSplit Contact] DB save warning:", dbErr?.message || dbErr);
    }

    return NextResponse.json(
      {
        success: true,
        message: "Your message has been sent to VidSplit support.",
        messageId: info.messageId,
        contactId,
      },
      { status: 201 }
    );
  } catch (err) {
    const errCode = err?.code || "";
    console.error("[VidSplit Contact] Gmail SMTP error:", errCode, sanitizeSmtpErrorMessage(err));

    const isAuthError = err?.responseCode === 535 || errCode === "EAUTH";
    const status = isAuthError
      ? 502
      : errCode === "ETIMEDOUT" || errCode === "ECONNECTION"
        ? 504
        : 502;

    return NextResponse.json(
      {
        success: false,
        message: isAuthError
          ? "Could not authenticate with Gmail SMTP. Check GMAIL_USER and GMAIL_APP_PASSWORD in .env.local."
          : "Could not deliver your message via Gmail SMTP right now. Please try again later.",
      },
      { status }
    );
  }
}
