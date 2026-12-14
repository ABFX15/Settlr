import type { Metadata } from "next";
import { Geist, Geist_Mono, JetBrains_Mono } from "next/font/google";
import Script from "next/script";
import ClientLayout from "@/components/ClientLayout";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
  display: "swap",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Offbank - Cross-border payments on stablecoin rails",
    template: "%s | Offbank",
  },
  description:
    "Offbank moves money across borders on stablecoin rails. On-ramp from local currency, pay suppliers and partners abroad in seconds, and off-ramp to a local bank account. Non-custodial, open 24/7.",
  alternates: { canonical: "/" },
  authors: [{ name: "Offbank" }],
  icons: {
    icon: [
      { url: "/new-logo-no-bg.png", sizes: "any" },
      { url: "/new-logo-no-bg.png", type: "image/png" },
    ],
    apple: "/new-logo-no-bg.png",
  },
  manifest: "/manifest.webmanifest",
  creator: "Offbank",
  publisher: "Offbank",
  metadataBase: new URL("https://offbankpay.com"),
  openGraph: {
    type: "website",
    locale: "en_US",
    url: "https://offbankpay.com",
    siteName: "Offbank",
    title: "Offbank - Cross-border payments on stablecoin rails",
    description:
      "On-ramp from local currency, pay anyone abroad in stablecoins, and off-ramp to a local bank account. Settles in seconds, non-custodial.",
    images: [
      {
        url: "/opengraph-image?v=3",
        width: 1200,
        height: 630,
        alt: "Offbank - Cross-border payments on stablecoin rails",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    site: "@offbankpay",
    title: "Offbank - Cross-border payments on stablecoin rails",
    description:
      "On-ramp, pay anyone abroad in stablecoins, and off-ramp to a local bank account. Settles in seconds, non-custodial.",
    images: ["/twitter-image?v=3"],
    creator: "@offbankpay",
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  verification: {
    google: "Frx2X8n3O_tmEfyTddihQJmV-4iOdYz5eX8uxtAiDdQ",
  },
  category: "technology",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" style={{ background: "#FFFFFF" }}>
      <head>
        {/* Preconnect to external domains loaded at runtime */}
        <link
          rel="preconnect"
          href="https://explorer-api.walletconnect.com"
          crossOrigin="anonymous"
        />
        <link rel="preconnect" href="https://www.googletagmanager.com" />

        {/* Favicons & app icons */}
        <link rel="icon" href="/new-logo-no-bg.png" sizes="any" />
        <link rel="icon" href="/new-logo-no-bg.png" type="image/png" />
        <link rel="apple-touch-icon" href="/new-logo-no-bg.png" />
        <link rel="manifest" href="/manifest.webmanifest" />

        {/* Mobile viewport with safe area support */}
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, viewport-fit=cover"
        />
        <meta name="theme-color" content="#f6f6f6" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />

        {/* Google Ads Tag (gtag.js) - lazyOnload to avoid competing for bandwidth */}
        <Script
          src="https://www.googletagmanager.com/gtag/js?id=AW-17871897491"
          strategy="lazyOnload"
        />
        <Script id="google-ads" strategy="lazyOnload">
          {`
            window.dataLayer = window.dataLayer || [];
            function gtag(){dataLayer.push(arguments);}
            gtag('js', new Date());
            gtag('config', 'AW-17871897491');
          `}
        </Script>
      </head>
      <body
        className={`${geistSans.variable} ${geistMono.variable} ${jetbrainsMono.variable} noise-global antialiased`}
        style={{ background: "#FFFFFF" }}
      >
        <ClientLayout>{children}</ClientLayout>
        {/* SSR-rendered navigation for search engine crawlers (visually hidden).
            Plain <a> is intentional: this is a pure-SSR SEO element and should
            not ship client-side routing JS. */}
        {/* eslint-disable @next/next/no-html-link-for-pages */}
        <nav aria-label="Site navigation" className="sr-only">
          <a href="/">Home</a>
          <a href="/send-payments">Cross-Border Payments</a>
          <a href="/products/on-off-ramp">On &amp; Off-Ramp</a>
          <a href="/products/invoices">Invoices</a>
          <a href="/compare">Compare</a>
          <a href="/compare/offbank-vs-cash-armored-cars">
            Offbank vs Cash &amp; Armored Cars
          </a>
          <a href="/compare/offbank-vs-high-risk-merchant-accounts">
            Offbank vs High-Risk Merchant Accounts
          </a>
          <a href="/demo">Demo</a>
          <a href="/learn">Knowledge Hub</a>
          <a href="/docs">Documentation</a>
          <a href="/industries/international-wholesale">International Wholesale</a>
          <a href="/industries/cannabis">Cannabis B2B Payments</a>
          <a href="/industries/cannabis-b2b-payments">
            Cannabis B2B Supply Chain Payments
          </a>
          <a href="/blog">Blog</a>
          <a href="/help">Help Center</a>
          <a href="/onboarding">Apply for the Private Rail</a>
          <a href="/onboarding">Get started</a>
          <a href="/privacy">Privacy Policy</a>
        </nav>
        {/* eslint-enable @next/next/no-html-link-for-pages */}
      </body>
    </html>
  );
}
