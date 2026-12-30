export function isEmail(value) {
  return /\S+@\S+\.\S+/.test(value || "");
}

export function cleanString(value) {
  return typeof value === "string" ? value.trim() : "";
}

export function validateRegister(body) {
  const payload = body && typeof body === "object" ? body : {};
  const name = cleanString(payload.name);
  const email = cleanString(payload.email).toLowerCase();
  const phone = cleanString(payload.phone);
  const password = typeof payload.password === "string" ? payload.password : "";
  const rawDuration = payload.defaultClipDuration;
  const defaultClipDuration =
    rawDuration === undefined || rawDuration === null || rawDuration === ""
      ? 30
      : Number(rawDuration);

  if (!name) return { error: "Name is required" };
  if (!isEmail(email)) return { error: "Valid email is required" };
  if (phone && (!/^[0-9+\-\s()]{8,}$/.test(phone) || phone.replace(/\D/g, "").length < 7)) {
    return { error: "Valid phone number is required" };
  }
  if (password.length < 6) return { error: "Password must be at least 6 characters" };
  if (!Number.isFinite(defaultClipDuration) || defaultClipDuration < 1) {
    return { error: "Default clip duration must be greater than 0" };
  }

  return { value: { name, email, phone, password, defaultClipDuration } };
}

export function validateLogin(body) {
  const payload = body && typeof body === "object" ? body : {};
  const email = cleanString(payload.email).toLowerCase();
  const password = typeof payload.password === "string" ? payload.password : "";
  if (!isEmail(email)) return { error: "Valid email is required" };
  if (!password) return { error: "Password is required" };
  return { value: { email, password } };
}

const STRICT_EMAIL_REGEX = /^[^\s@<>()[\]\\,;:\s"]+@[^\s@<>()[\]\\,;:\s"]+\.[^\s@<>()[\]\\,;:\s"]{2,}$/;

export function hasHeaderControlChars(value) {
  return /[\r\n\0]/.test(String(value || ""));
}

export function validateContact(body) {
  const payload = body && typeof body === "object" && !Array.isArray(body) ? body : {};
  const name = cleanString(payload.name);
  const email = cleanString(payload.email).toLowerCase();
  const phone = cleanString(payload.phone);
  const subject = cleanString(payload.subject);
  const message = cleanString(payload.message);

  if (!name || name.length < 2) return { error: "Full name must be at least 2 characters" };
  if (name.length > 120) return { error: "Full name must be 120 characters or fewer" };
  if (hasHeaderControlChars(name)) return { error: "Full name contains invalid characters" };

  if (!email || email.length > 254 || !STRICT_EMAIL_REGEX.test(email) || hasHeaderControlChars(email)) {
    return { error: "Valid email address is required" };
  }

  if (phone && (!/^[0-9+\-\s()]{8,24}$/.test(phone) || hasHeaderControlChars(phone))) {
    return { error: "Valid phone number is required" };
  }

  if (!subject || subject.length < 2) return { error: "Subject is required" };
  if (subject.length > 160) return { error: "Subject must be 160 characters or fewer" };
  if (hasHeaderControlChars(subject)) return { error: "Subject contains invalid characters" };

  if (!message || message.length < 10) return { error: "Message must be at least 10 characters" };
  if (message.length > 5000) return { error: "Message must be 5000 characters or fewer" };

  return { value: { name, email, phone, subject, message } };
}

export function validateVideoJob(body) {
  const title = cleanString(body.title || "Untitled video job");
  const sourceType = cleanString(body.sourceType);
  const sourceValue = cleanString(body.sourceValue);
  const chunkDuration = Number(body.chunkDuration || 30);
  const status = cleanString(body.status || "queued");
  const clips = Array.isArray(body.clips) ? body.clips : [];

  if (!["upload", "local", "youtube"].includes(sourceType)) return { error: "Invalid source type" };
  if (!sourceValue) return { error: "Source value is required" };
  if (chunkDuration < 1) return { error: "Chunk duration must be greater than 0" };

  return { value: { title, sourceType, sourceValue, chunkDuration, status, clips } };
}

const VALID_SOURCES = ["upload", "local", "youtube"];
const VALID_QUALITIES = ["best", "1080p", "720p", "480p"];
const VALID_THEMES = ["light", "dark", "ocean", "violet", "sunset", "emerald"];

export function validateProfileUpdate(body) {
  const payload = body && typeof body === "object" ? body : {};
  const result = {};

  if (payload.name !== undefined) {
    const name = cleanString(payload.name);
    if (!name) return { error: "Name is required" };
    result.name = name;
  }

  if (payload.email !== undefined) {
    const email = cleanString(payload.email).toLowerCase();
    if (!isEmail(email)) return { error: "Valid email is required" };
    result.email = email;
  }

  if (payload.phone !== undefined) {
    const phone = cleanString(payload.phone);
    if (phone && (!/^[0-9+\-\s()]{8,}$/.test(phone) || phone.replace(/\D/g, "").length < 7)) {
      return { error: "Valid phone number is required" };
    }
    result.phone = phone;
  }

  if (payload.bio !== undefined) {
    const bio = cleanString(payload.bio);
    if (bio.length > 280) return { error: "Bio must be 280 characters or fewer" };
    result.bio = bio;
  }

  if (payload.location !== undefined) {
    const location = cleanString(payload.location);
    if (location.length > 120) return { error: "Location must be 120 characters or fewer" };
    result.location = location;
  }

  if (payload.socialHandle !== undefined) {
    const socialHandle = cleanString(payload.socialHandle);
    if (socialHandle.length > 80) return { error: "Social handle must be 80 characters or fewer" };
    result.socialHandle = socialHandle;
  }

  if (payload.settings && typeof payload.settings === "object") {
    const nextSettings = {};
    if (payload.settings.defaultClipDuration !== undefined) {
      const duration = Number(payload.settings.defaultClipDuration);
      if (!Number.isFinite(duration) || duration < 1 || duration > 600) {
        return { error: "Default clip duration must be between 1 and 600 seconds" };
      }
      nextSettings.defaultClipDuration = Math.round(duration);
    }
    if (payload.settings.preferredSourceType !== undefined) {
      const src = cleanString(payload.settings.preferredSourceType);
      if (!VALID_SOURCES.includes(src)) return { error: "Invalid preferred source type" };
      nextSettings.preferredSourceType = src;
    }
    if (payload.settings.preferredQuality !== undefined) {
      const quality = cleanString(payload.settings.preferredQuality);
      if (!VALID_QUALITIES.includes(quality)) return { error: "Invalid preferred download quality" };
      nextSettings.preferredQuality = quality;
    }
    if (payload.settings.autoPlaySequence !== undefined) {
      nextSettings.autoPlaySequence = Boolean(payload.settings.autoPlaySequence);
    }
    if (payload.settings.preferredTheme !== undefined) {
      const theme = cleanString(payload.settings.preferredTheme);
      if (!VALID_THEMES.includes(theme)) return { error: "Invalid theme selection" };
      nextSettings.preferredTheme = theme;
    }
    result.settings = nextSettings;
  }

  if (payload.newPassword !== undefined && payload.newPassword !== "") {
    const newPassword = String(payload.newPassword);
    const currentPassword = typeof payload.currentPassword === "string" ? payload.currentPassword : "";
    if (newPassword.length < 6) return { error: "New password must be at least 6 characters" };
    result.currentPassword = currentPassword;
    result.newPassword = newPassword;
  }

  return { value: result };
}

export function validateForgotPassword(body) {
  const payload = body && typeof body === "object" && !Array.isArray(body) ? body : {};
  const email = cleanString(payload.email).toLowerCase();

  if (!email || email.length > 254 || !STRICT_EMAIL_REGEX.test(email) || hasHeaderControlChars(email)) {
    return { error: "Please enter a valid email address" };
  }

  return { value: { email } };
}

export function getPasswordStrengthChecks(password) {
  const value = typeof password === "string" ? password : "";
  return {
    minLength: value.length >= 8,
    uppercase: /[A-Z]/.test(value),
    lowercase: /[a-z]/.test(value),
    number: /[0-9]/.test(value),
    special: /[^A-Za-z0-9\s]/.test(value),
  };
}

export function validatePasswordStrength(password) {
  const value = typeof password === "string" ? password : "";
  const checks = getPasswordStrengthChecks(value);

  if (!checks.minLength) {
    return { valid: false, checks, error: "Password must be at least 8 characters long" };
  }
  if (!checks.uppercase) {
    return { valid: false, checks, error: "Password must include at least one uppercase letter" };
  }
  if (!checks.lowercase) {
    return { valid: false, checks, error: "Password must include at least one lowercase letter" };
  }
  if (!checks.number) {
    return { valid: false, checks, error: "Password must include at least one number" };
  }
  if (!checks.special) {
    return { valid: false, checks, error: "Password must include at least one special character" };
  }

  return { valid: true, checks, error: "" };
}

export function validateResetPassword(body) {
  const payload = body && typeof body === "object" && !Array.isArray(body) ? body : {};
  const token = cleanString(payload.token);
  const password = typeof payload.password === "string" ? payload.password : "";
  const hasConfirm = payload.confirmPassword !== undefined;
  const confirmPassword = typeof payload.confirmPassword === "string" ? payload.confirmPassword : "";

  if (!token || !/^[a-f0-9]{64}$/i.test(token)) {
    return { error: "Invalid or missing password reset token." };
  }

  const strength = validatePasswordStrength(password);
  if (!strength.valid) {
    return { error: strength.error };
  }

  if (hasConfirm && password !== confirmPassword) {
    return { error: "Passwords do not match" };
  }

  return { value: { token: token.toLowerCase(), password } };
}
