# VidSplit Mobile (React Native + Expo)

Native mobile companion app for the VidSplit Next.js backend (`E:\VidSplit\vidsplit`).

## Features
- **Split Studio**: Pick videos from your phone (`expo-document-picker`), enter a PC file path, or paste a YouTube URL. Streams reels in sequence one by one (`SequenceReelViewer`) with native video playback (`expo-av`), `Save & Next`, `Prev`/`Next`, `Reel #` jump, and sequence queue list.
- **Download Studio**: Fetch info and download YouTube, Instagram, or Facebook media in MP4/MP3 and save/share files directly on your phone.
- **Dashboard & Account**: JWT login/register (`Authorization: Bearer`), profile, server URL switcher (`10.0.2.2:3000`, LAN IP, or hosted HTTPS), and dark/light theme.

## Run locally
1. Start the VidSplit Next.js backend in the parent directory (`E:\VidSplit\vidsplit`):
   ```powershell
   npm run dev
   ```
2. Install dependencies and start Expo in `E:\VidSplit\vidsplit\mobile`:
   ```powershell
   cd mobile
   npm install
   npx expo start
   ```
3. On Android Emulator, the default API URL `http://10.0.2.2:3000` points to your PC's port `3000`.
4. On a physical phone (Expo Go), open the **Account** tab and set **VidSplit Backend URL** to your PC's Wi-Fi IP (e.g. `http://192.168.x.x:3000`).
