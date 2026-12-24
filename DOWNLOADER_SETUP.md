# VidSplit Downloader Setup

The downloader UI and API routes are implemented.

## Required packages

Run this in `E:\VidSplit\vidsplit`:

```bash
npm install yt-dlp-exec fluent-ffmpeg ffmpeg-static
```

If npm has cache permission issues, use the project-local cache:

```bash
npm install yt-dlp-exec fluent-ffmpeg ffmpeg-static --cache .\.npm-cache
```

## API routes

- `GET /api/download/youtube?url=...`
- `POST /api/download/youtube`
- `GET /api/download/instagram?url=...`
- `POST /api/download/instagram`
- `GET /api/download/facebook?url=...`
- `POST /api/download/facebook`
- `GET /api/history`

All routes use the existing JWT session. Login is required.

## Supported flow

1. User logs in.
2. User opens `/downloader`.
3. User selects YouTube, Instagram, or Facebook.
4. User pastes a URL.
5. App fetches title, thumbnail, duration, quality options.
6. User selects MP4 or MP3.
7. API downloads with `yt-dlp-exec`.
8. FFmpeg is used through `ffmpeg-static` for merge/audio processing.
9. Download history is saved in MongoDB Atlas.

## Output

Downloaded files are saved under:

```text
public/downloads
```

They are served from:

```text
/downloads/<file-name>
```

## Important

Use downloading only for videos you own, created, or have permission to download.
