import "./globals.css";
import Footer from "../components/Footer";
import GoogleAnalytics from "../components/GoogleAnalytics";
import Navbar from "../components/Navbar";
import ScrollToTop from "../components/ScrollToTop";
import ThemeProvider from "../components/ThemeProvider";

export const metadata = {
  title: "VidSplit | Premium Video Splitter",
  description: "A premium reel generator and video splitting workspace for creators.",
  icons: {
    icon: "/logo.png",
    apple: "/logo.png",
  },
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <GoogleAnalytics />
        <ThemeProvider>
          <Navbar />
          {children}
          <Footer />
          <ScrollToTop />
        </ThemeProvider>
      </body>
    </html>
  );
}
