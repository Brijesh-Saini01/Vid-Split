import nodemailer from "nodemailer";

const DEFAULT_PRODUCTION_APP_URL = "https://vid-split-psi.vercel.app";
const PLACEHOLDER_VALUES = new Set(["YOUR_GMAIL_APP_PASSWORD", "YOUR_GMAIL_ADDRESS"]);
const EMAIL_FORMAT_REGEX = /^[^\s@<>()[\]\\,;:\s"]+@[^\s@<>()[\]\\,;:\s"]+\.[^\s@<>()[\]\\,;:\s"]{2,}$/;

export function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function isConfiguredValue(value) {
  const trimmed = String(value || "").trim();
  return Boolean(trimmed) && !PLACEHOLDER_VALUES.has(trimmed);
}

function isLocalHostname(hostname) {
  const normalized = String(hostname || "").toLowerCase();
  return (
    normalized === "localhost" ||
    normalized === "127.0.0.1" ||
    normalized === "::1" ||
    normalized === "[::1]"
  );
}

export function getGmailConfig({ requireContactRecipient = true } = {}) {
  const user = (process.env.GMAIL_USER || "").trim();
  const appPassword = (process.env.GMAIL_APP_PASSWORD || "").trim();
  const recipientEmail = (process.env.CONTACT_EMAIL || "").trim();

  const missing = [];
  if (!isConfiguredValue(user) || !EMAIL_FORMAT_REGEX.test(user)) {
    missing.push("GMAIL_USER");
  }
  if (!isConfiguredValue(appPassword)) {
    missing.push("GMAIL_APP_PASSWORD");
  }
  if (
    requireContactRecipient &&
    (!isConfiguredValue(recipientEmail) || !EMAIL_FORMAT_REGEX.test(recipientEmail))
  ) {
    missing.push("CONTACT_EMAIL");
  }

  return {
    configured: missing.length === 0,
    missing,
    user,
    appPassword,
    recipientEmail: isConfiguredValue(recipientEmail) && EMAIL_FORMAT_REGEX.test(recipientEmail)
      ? recipientEmail
      : user,
  };
}

export function createGmailTransporter(gmailConfig) {
  return nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: {
      user: gmailConfig.user,
      pass: gmailConfig.appPassword,
    },
    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 20000,
  });
}

/**
 * Resolve the trusted public frontend URL for password reset links.
 * Never derives the origin from incoming request Host/Origin headers to prevent
 * host-header poisoning attacks, and avoids emitting localhost URLs in emails.
 */
export function getResetAppBaseUrl() {
  const candidates = [process.env.NEXT_PUBLIC_APP_URL, process.env.APP_URL];

  for (const raw of candidates) {
    const trimmed = String(raw || "").trim();
    if (!trimmed) continue;

    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") continue;
      if (isLocalHostname(parsed.hostname)) continue;

      // Always prefer HTTPS for non-local domains.
      if (parsed.protocol === "http:") {
        parsed.protocol = "https:";
      }
      return parsed.origin.replace(/\/+$/, "");
    } catch {
      // Ignore malformed env values and continue to fallback.
    }
  }

  return DEFAULT_PRODUCTION_APP_URL;
}

export function sanitizeSmtpErrorMessage(err) {
  const raw = String(err?.message || "SMTP delivery failed.");
  return raw
    .replace(/token=[^&\s"']+/gi, "token=[REDACTED]")
    .replace(/https?:\/\/[^\s"']*reset-password[^\s"']*/gi, "[REDACTED_RESET_URL]")
    .slice(0, 240);
}

export async function sendPasswordResetEmail({ to, name, resetUrl }) {
  const gmail = getGmailConfig({ requireContactRecipient: false });
  if (!gmail.configured) {
    const configErr = new Error("Gmail SMTP is not configured.");
    configErr.code = "SMTP_NOT_CONFIGURED";
    throw configErr;
  }

  const baseUrl = getResetAppBaseUrl();
  const logoUrl = `${baseUrl}/logo.png`;
  const supportEmail = gmail.recipientEmail || gmail.user;
  const escapedName = escapeHtml(name || "there");
  const escapedResetUrl = escapeHtml(resetUrl);
  const escapedLogoUrl = escapeHtml(logoUrl);
  const escapedSupportEmail = escapeHtml(supportEmail);

  const subject = "Reset your VidSplit password";

  const html = `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${subject}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f1f5f9;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;">
            <tr>
              <td style="background:linear-gradient(135deg,#0b1220 0%,#0f2933 60%,#113b3a 100%);padding:28px 32px;">
                <table role="presentation" cellspacing="0" cellpadding="0" border="0">
                  <tr>
                    <td style="vertical-align:middle;padding-right:12px;">
                      <img src="${escapedLogoUrl}" alt="VidSplit" width="44" height="44" style="display:block;border-radius:50%;border:2px solid rgba(24,183,165,0.45);" />
                    </td>
                    <td style="vertical-align:middle;">
                      <div style="font-size:22px;font-weight:800;line-height:1.1;color:#ffffff;letter-spacing:-0.01em;">
                        Vid<span style="color:#18b7a5;">Split</span>
                      </div>
                      <div style="font-size:11px;font-weight:700;letter-spacing:0.16em;text-transform:uppercase;color:#94a3b8;margin-top:2px;">
                        Account Security
                      </div>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="padding:32px;">
                <h1 style="margin:0 0 12px;font-size:22px;font-weight:800;color:#0f172a;">Reset your password</h1>
                <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#334155;">
                  Hi ${escapedName},
                </p>
                <p style="margin:0 0 24px;font-size:15px;line-height:1.6;color:#334155;">
                  We received a request to reset the password for your VidSplit account. Click the button below to choose a new password.
                </p>
                <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 24px;">
                  <tr>
                    <td align="center" style="border-radius:10px;background-color:#18b7a5;">
                      <a href="${escapedResetUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:14px 28px;font-size:15px;font-weight:700;color:#0b1220;text-decoration:none;border-radius:10px;">
                        Reset Password
                      </a>
                    </td>
                  </tr>
                </table>
                <div style="margin:0 0 20px;padding:14px 16px;background-color:#fffbeb;border:1px solid #fde68a;border-radius:10px;">
                  <p style="margin:0;font-size:13px;line-height:1.5;color:#92400e;">
                    <strong>Expires in 15 minutes.</strong> For your security, this password reset link can only be used once and will expire 15 minutes after it was requested.
                  </p>
                </div>
                <p style="margin:0 0 8px;font-size:13px;line-height:1.5;color:#64748b;">
                  If the button above does not work, copy and paste this link into your browser:
                </p>
                <p style="margin:0 0 24px;padding:12px;background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;word-break:break-all;font-size:12px;line-height:1.5;">
                  <a href="${escapedResetUrl}" style="color:#0f766e;text-decoration:none;">${escapedResetUrl}</a>
                </p>
                <hr style="border:0;border-top:1px solid #e2e8f0;margin:24px 0;" />
                <p style="margin:0;font-size:13px;line-height:1.6;color:#64748b;">
                  <strong>Security Notice:</strong> If you did not request a password reset, you can safely ignore this email. Your password will remain unchanged and no action is required.
                </p>
              </td>
            </tr>
            <tr>
              <td style="background-color:#f8fafc;padding:20px 32px;border-top:1px solid #e2e8f0;">
                <p style="margin:0;font-size:12px;line-height:1.6;color:#64748b;">
                  This automated email was sent by VidSplit. Need help? Contact us at
                  <a href="mailto:${escapedSupportEmail}" style="color:#0f766e;text-decoration:none;font-weight:600;">${escapedSupportEmail}</a>.
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const text = [
    `Hi ${name || "there"},`,
    "",
    "We received a request to reset the password for your VidSplit account.",
    "Open the link below to choose a new password:",
    "",
    resetUrl,
    "",
    "This link will expire in 15 minutes and can only be used once.",
    "",
    "Security Notice: If you did not request a password reset, you can safely ignore this email. Your password will remain unchanged.",
    "",
    `Need help? Contact ${supportEmail}`,
  ].join("\n");

  const transporter = createGmailTransporter(gmail);
  const info = await transporter.sendMail({
    from: {
      name: "VidSplit Security",
      address: gmail.user,
    },
    to,
    subject,
    text,
    html,
  });

  const acceptedList = Array.isArray(info?.accepted) ? info.accepted : [];
  if (!info?.messageId || acceptedList.length === 0) {
    const rejectErr = new Error("Gmail SMTP did not accept the password reset email.");
    rejectErr.code = "SMTP_REJECTED";
    throw rejectErr;
  }

  return { messageId: info.messageId };
}
