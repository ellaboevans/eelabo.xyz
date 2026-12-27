import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, IBM_Plex_Mono } from "next/font/google";
import "./globals.css";
import SiteHeader from "@/components/site-header";
import SiteFooter from "@/components/site-footer";
import CommandPalette from "@/components/command-palette";
import ThemeProviderWithMeta from "../lib/provider";
import { getAbsoluteUrl, getSiteUrl, SITE_CONFIG } from "@/lib/seo/site";
import JsonLd from "@/components/json-ld";
import { siteSchema } from "@/schema/site-schema";
import { Analytics } from "@vercel/analytics/next";
import LyketProvider from "@/components/lyket-provider";

const geistMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  weight: ["400", "500"],
  display: "swap",
});

const geist = Geist({
  subsets: ["latin"],
  variable: "--font-paragraph",
  weight: ["400", "500", "600"],
  display: "swap",
});

// For the IPA line under the name: Geist has no IPA letters.
const plexMono = IBM_Plex_Mono({
  subsets: ["latin", "latin-ext"],
  variable: "--font-ipa",
  weight: ["400"],
  display: "swap",
});

const googleSiteVerification = process.env.GOOGLE_SITE_VERIFICATION;
const bingSiteVerification = process.env.BING_SITE_VERIFICATION;

const verification: NonNullable<Metadata["verification"]> = {
  ...(googleSiteVerification ? { google: googleSiteVerification } : {}),
  ...(bingSiteVerification ? { other: { "msvalidate.01": bingSiteVerification } } : {}),
};

export const metadata: Metadata = {
  metadataBase: new URL(getSiteUrl()),
  title: {
    template: `%s | ${SITE_CONFIG.shortName}`,
    default: SITE_CONFIG.shortName,
  },
  applicationName: SITE_CONFIG.siteName,
  description: SITE_CONFIG.defaultDescription,
  keywords: ["Software Engineer", "Web Developer", "Open Source"],
  authors: [{ name: SITE_CONFIG.authorName, url: getAbsoluteUrl("/") }],
  creator: SITE_CONFIG.authorName,
  publisher: SITE_CONFIG.authorName,
  alternates: {
    canonical: getAbsoluteUrl("/"),
    types: {
      "application/rss+xml": getAbsoluteUrl("/feed.xml"),
    },
  },
  robots: {
    index: true,
    follow: true,
  },
  verification,
  referrer: "origin-when-cross-origin",
  icons: {
    icon: [{ url: "/favicon.ico" }],
    shortcut: ["/favicon.ico"],
    apple: [{ url: "/favicon.ico" }],
  },
  openGraph: {
    title: SITE_CONFIG.name,
    description: SITE_CONFIG.defaultDescription,
    url: getAbsoluteUrl("/"),
    siteName: SITE_CONFIG.siteName,
    locale: SITE_CONFIG.locale,
    images: [
      {
        url: getAbsoluteUrl("/opengraph-image"),
        width: 1200,
        height: 630,
        alt: SITE_CONFIG.siteName,
      },
    ],
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_CONFIG.name,
    description: SITE_CONFIG.defaultDescription,
    creator: SITE_CONFIG.twitterHandle,
    images: [getAbsoluteUrl("/opengraph-image")],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  minimumScale: 1,
  maximumScale: 5,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fcfcfc" },
    { media: "(prefers-color-scheme: dark)", color: "#121212" },
  ],
  userScalable: true,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        className={`${geistMono.variable} ${geist.variable} ${plexMono.variable} antialiased`}
        style={{ ["--font-heading" as string]: "var(--font-paragraph)" }}
      >
        <JsonLd id="global-site-schema" data={siteSchema} />
        <Analytics />
        <ThemeProviderWithMeta>
          <LyketProvider>
            <a
              href="#content"
              className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:bg-(--foreground) focus:text-(--background) focus:px-3 focus:py-2"
            >
              Skip to content
            </a>
            <CommandPalette hideTrigger />
            <div className="min-h-screen px-6 pt-24 pb-30">
              <div className="max-w-[600px] mx-auto flex flex-col gap-16">
                <SiteHeader />
                <main id="content" tabIndex={-1} className="focus:outline-none">
                  {children}
                </main>
                <SiteFooter />
              </div>
            </div>
          </LyketProvider>
        </ThemeProviderWithMeta>
      </body>
    </html>
  );
}
