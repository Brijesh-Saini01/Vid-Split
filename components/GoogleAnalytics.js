"use client";

import Script from "next/script";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { GA_MEASUREMENT_ID, IS_VALID_GA_ID, pageview } from "../lib/analytics";

export default function GoogleAnalytics() {
  const pathname = usePathname();

  useEffect(() => {
    if (!IS_VALID_GA_ID || !pathname) return;
    pageview(pathname);
  }, [pathname]);

  if (!IS_VALID_GA_ID) return null;

  return (
    <>
      <Script
        id="ga4-gtag-js"
        src={`https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`}
        strategy="afterInteractive"
      />
      <Script
        id="ga4-gtag-init"
        strategy="afterInteractive"
        dangerouslySetInnerHTML={{
          __html: `
            window.dataLayer = window.dataLayer || [];
            if (typeof window.gtag !== 'function') {
              window.gtag = function(){window.dataLayer.push(arguments);};
            }
            if (!window.__vidsplitGaConfigured) {
              window.__vidsplitGaConfigured = true;
              window.gtag('js', new Date());
              window.gtag('config', '${GA_MEASUREMENT_ID}', { send_page_view: false, anonymize_ip: true });
            }
          `,
        }}
      />
    </>
  );
}
