# Vid-Split

**AI-Powered Video Splitting Application**

Vid-Split is a video processing application designed to split long videos into short, social-media-ready clips.

## Features

- Video splitting into short clips.
- YouTube video downloading.
- User authentication and registration.
- User dashboard.
- Video history and clip management.
- Android mobile application.
- Responsive web interface.

## Technologies

- Next.js
- React
- Node.js
- MongoDB
- React Native
- Expo

## Project Structure

- `app/` – Next.js application and API routes.
- `components/` – Reusable UI components.
- `lib/` – Application utilities and services.
- `models/` – Database models.
- `mobile/` – Android mobile application.

## Getting Started

Install dependencies:

```bash
npm install
```

Start the development server:

```bash
npm run dev
```

Open http://localhost:3000
https://vid-split-psi.vercel.app/ in your browser.

## Password Reset & Environment Variables

VidSplit includes secure Forgot Password and Reset Password flows inside Next.js App Router:

- Pages: `/forgot-password` and `/reset-password`
- API routes: `POST /api/auth/forgot-password` and `POST /api/auth/reset-password`
- Security: 32-byte crypto random tokens stored only as SHA-256 hashes, 15-minute expiry, atomic single-use consumption, bcrypt (cost 12) password hashing, JWT invalidation via `tokenVersion`, rate limiting, and generic non-enumerating responses.

Required environment variables (set in **Vercel** for the Next.js app, and mirror SMTP/APP URL vars on **Render** if hosting the backend there):

| Variable | Purpose | Example |
| --- | --- | --- |
| `MONGODB_URI` | MongoDB Atlas connection string | `mongodb+srv://...` |
| `DISABLE_LOCAL_DB_FALLBACK` | Fail loudly if Atlas is unreachable in production | `true` |
| `JWT_SECRET` | Strong random secret for signing JWTs | *(secret)* |
| `JWT_EXPIRES_IN` | JWT lifetime | `7d` |
| `NEXT_PUBLIC_APP_URL` | Trusted production frontend URL used in reset emails | `https://vid-split-psi.vercel.app` |
| `GMAIL_USER` | Gmail sender address (server-only) | `your-account@gmail.com` |
| `GMAIL_APP_PASSWORD` | 16-character Google App Password (server-only) | *(secret)* |
| `CONTACT_EMAIL` | Support recipient email (server-only) | `support@example.com` |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Google OAuth credentials (optional) | *(secret)* |

### Gmail SMTP Setup

1. Enable **2-Step Verification** on the Google account used for `GMAIL_USER`.
2. Create an **App Password** under Google Account &rarr; Security &rarr; App passwords.
3. Paste the generated password into `GMAIL_APP_PASSWORD` on Vercel (and Render if applicable).
4. Set `NEXT_PUBLIC_APP_URL=https://vid-split-psi.vercel.app` and redeploy so reset links point to production.

## License

All rights reserved. Contact the project owner for permission to use or distribute this software.