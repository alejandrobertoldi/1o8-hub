import type { Metadata } from "next";
import localFont from "next/font/local";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "./globals.css";
import { SessionProvider } from "@/components/providers/session-provider";
import { QueryProvider } from "@/components/providers/query-provider";
import { ThemeProvider } from "@/components/providers/theme-provider";
import { LayoutRouter } from "@/components/layout/layout-router";
import { Toaster } from "@/components/ui/sonner";
import { VersionBadge } from "@/components/layout/version-badge";

// Fonts ship with the project (src/fonts, the geist package) instead of being
// downloaded from Google Fonts at build time, which made Vercel builds fail.
const geistSans = GeistSans;
const geistMono = GeistMono;

// 1o8 brand typeface (docs/brand/1O8-BRAND.md): Inter, variable weight (latin).
const inter = localFont({
  src: "../fonts/inter-latin-wght-normal.woff2",
  variable: "--font-inter",
  weight: "100 900",
  display: "swap",
});

export const metadata: Metadata = {
  title: "1o8 Hub",
  description: "Internal operations hub for 1o8 Agency",
  icons: {
    icon: "/favicon.png",
    apple: "/apple-icon.png",
  },
  // Link previews (Slack, WhatsApp, iMessage…) show the 1o8 mark, not a generic icon.
  metadataBase: new URL(
    process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3108",
  ),
  openGraph: {
    title: "1o8 Hub",
    description: "Internal operations hub for 1o8 Agency",
    siteName: "1o8 Hub",
    images: [{ url: "/favicon.png", width: 256, height: 256, alt: "1o8" }],
  },
  twitter: { card: "summary", title: "1o8 Hub", images: ["/favicon.png"] },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} ${inter.variable}`}
      suppressHydrationWarning
    >
      <body className="antialiased relative isolate" suppressHydrationWarning>
        <ThemeProvider>
          <SessionProvider>
            <QueryProvider>
              <LayoutRouter>{children}</LayoutRouter>
              <Toaster />
              <VersionBadge />
            </QueryProvider>
          </SessionProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
