const globalRateStore = globalThis;
if (!globalRateStore.__vidsplitRateLimitStores) {
  globalRateStore.__vidsplitRateLimitStores = new Map();
}

export function getClientIp(request) {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0].trim();
    if (first) return first;
  }
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

function getBucket(namespace) {
  const stores = globalRateStore.__vidsplitRateLimitStores;
  if (!stores.has(namespace)) {
    stores.set(namespace, new Map());
  }
  return stores.get(namespace);
}

export function checkRateLimit({ namespace = "default", key, windowMs, maxRequests }) {
  const store = getBucket(namespace);
  const now = Date.now();

  if (store.size > 500) {
    for (const [entryKey, timestamps] of store.entries()) {
      const active = timestamps.filter((t) => now - t < windowMs);
      if (active.length === 0) store.delete(entryKey);
      else store.set(entryKey, active);
    }
  }

  const recent = (store.get(key) || []).filter((t) => now - t < windowMs);
  if (recent.length >= maxRequests) {
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((windowMs - (now - recent[0])) / 1000)
    );
    return { allowed: false, retryAfterSeconds };
  }

  recent.push(now);
  store.set(key, recent);
  return { allowed: true, retryAfterSeconds: 0 };
}
