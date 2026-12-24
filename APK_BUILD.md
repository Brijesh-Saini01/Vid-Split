# Build VidSplit as an APK

VidSplit is a Next.js app with API routes, MongoDB Atlas, and JWT auth. For Android, use a WebView wrapper such as Capacitor.

## Important

Next.js API routes do not run inside an offline APK by themselves. For a real APK, deploy the Next.js app/API first, then point the Android wrapper to that hosted URL.

Good hosting options:

- Vercel for the Next.js app
- Render/Railway/VPS for a separate backend if you split it later
- MongoDB Atlas stays as the database

## Install Android requirements

Install:

- Android Studio
- Android SDK
- Java JDK 17+

Then verify:

```bash
java -version
adb version
```

## Add Capacitor

From `E:\VidSplit\vidsplit`:

```bash
npm install @capacitor/core @capacitor/cli @capacitor/android
npx cap init VidSplit app.vidsplit.mobile --web-dir=out
```

## Option A: APK opens hosted VidSplit app

Use this when your Next.js app is deployed online.

Create or edit `capacitor.config.json`:

```json
{
  "appId": "app.vidsplit.mobile",
  "appName": "VidSplit",
  "webDir": "out",
  "server": {
    "url": "https://your-vidsplit-domain.com",
    "cleartext": false
  }
}
```

Then:

```bash
npx cap add android
npx cap open android
```

In Android Studio:

```text
Build > Build Bundle(s) / APK(s) > Build APK(s)
```

## Option B: Static frontend APK

This is only for static pages. Next.js API routes will not be included.

You would need to adjust the app so frontend API calls point to a hosted backend URL.

Then add this to `next.config.js`:

```js
const nextConfig = {
  output: "export",
  images: {
    unoptimized: true,
  },
};

module.exports = nextConfig;
```

Build static files:

```bash
npm run build
npx cap add android
npx cap copy android
npx cap open android
```

Then build the APK in Android Studio.

## Current blocker on this machine

Capacitor could not be installed here because the package download was blocked. Android SDK/ADB also was not found in this environment.
