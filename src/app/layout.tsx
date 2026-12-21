import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { TooltipProvider } from "@/components/ui/tooltip";
import { GlobalNetworkErrorGuard } from "@/components/common/GlobalNetworkErrorGuard";
import { ClientOnboardingGuide } from "@/components/onboarding/client-onboarding-guide";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });

export const metadata: Metadata = {
  title: "TRANSHOLA • Corporate & Group Charter",
  description: "Enterprise Transport Booking Platform",
  icons: {
    icon: [
      { url: '/favicon.svg?v=master-dna-v1', type: 'image/svg+xml' },
      { url: '/favicon-32x32.png?v=master-dna-v1', sizes: '32x32', type: 'image/png' },
      { url: '/favicon-48x48.png?v=master-dna-v1', sizes: '48x48', type: 'image/png' },
      { url: '/favicon.ico?v=master-dna-v1' },
    ],
    apple: [
      { url: '/apple-touch-icon.png?v=master-dna-v1' },
    ],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <head>
        <link rel="icon" href="/favicon.svg?v=master-dna-v1" type="image/svg+xml" />
        <link rel="icon" href="/favicon-32x32.png?v=master-dna-v1" sizes="32x32" type="image/png" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png?v=master-dna-v1" />
        <script dangerouslySetInnerHTML={{
          __html: `
            (function() {
              try {
                var rawCookies = document.cookie.split(';');
                var sbGroups = {};
                for (var i = 0; i < rawCookies.length; i++) {
                  var c = rawCookies[i].trim();
                  var eqIdx = c.indexOf('=');
                  if (eqIdx === -1) continue;
                  var cName = c.substring(0, eqIdx);
                  var cVal = c.substring(eqIdx + 1);
                  if (cVal.indexOf('OY2hIsG9vbIZRg1bLu3fAYy') !== -1) {
                    document.cookie = cName + '=; path=/; max-age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT;';
                    document.cookie = cName + '=; path=/; domain=.transhola.com; max-age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT;';
                    continue;
                  }
                  if (cName.indexOf('sb-') === 0) {
                    var base = cName.replace(/\.\d+$/, '');
                    if (!sbGroups[base]) sbGroups[base] = [];
                    sbGroups[base].push(cName);
                  }
                }
                var isProd = location.hostname.indexOf('transhola.com') !== -1;
                for (var b in sbGroups) {
                  var isDevHostCookie = isProd && (b.indexOf('localhost') !== -1 || b.indexOf('127') !== -1);
                  var chunks = sbGroups[b];
                  if (isDevHostCookie || chunks.length > 3) {
                    for (var k = 0; k < chunks.length; k++) {
                      var targetName = chunks[k];
                      if (isDevHostCookie || k >= 3) {
                        document.cookie = targetName + '=; path=/; max-age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT;';
                        document.cookie = targetName + '=; path=/; domain=' + location.hostname + '; max-age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT;';
                        document.cookie = targetName + '=; path=/; domain=.transhola.com; max-age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT;';
                      }
                    }
                  }
                }
              } catch (e) {}
            })();
          `
        }} />
      </head>
      <body
        className={`${inter.variable} font-sans bg-background text-foreground min-h-screen`}
      >
        <TooltipProvider>
          <GlobalNetworkErrorGuard />
          {children}
          <ClientOnboardingGuide />
        </TooltipProvider>
      </body>
    </html>
  );
}
