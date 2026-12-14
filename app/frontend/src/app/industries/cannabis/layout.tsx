import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Cannabis & Marijuana B2B Payments, Stop Getting Debanked",
  description:
    "Pay cannabis and marijuana cultivators and distributors instantly in stablecoins. No bank account needed, no debanking risk. 1% flat fee, OFAC-compliant.",
  keywords: [
    "cannabis B2B payments",
    "marijuana payment processing",
    "cannabis vendor payments",
    "debanked dispensary payments",
    "cannabis supply chain payments",
    "cannabis stablecoin payments",
    "marijuana B2B pay",
    "cannabis cultivator payments",
    "cannabis distributor payments",
    "legal cannabis payment solution",
    "cannabis banking alternative",
    "dispensary payment processing",
    "cannabis cashless payments",
    "hemp B2B payments",
    "cannabis stablecoin payments",
    "marijuana debanking solution",
    "cannabis compliance payments",
    "cannabis 280E tax payments",
    "cannabis cash elimination",
    "cannabis armored transport alternative",
  ],
  alternates: { canonical: "/industries/cannabis" },
  openGraph: {
    type: "website",
    locale: "en_US",
    siteName: "Offbank",
    title: "Cannabis & Marijuana B2B Payments, Stop Getting Debanked",
    description:
      "Pay cannabis and marijuana suppliers instantly in stablecoins. No bank account, no debanking risk. 1% flat fee with full compliance.",
    url: "https://offbankpay.com/industries/cannabis",
    images: [
      {
        url: "/opengraph-image?v=3",
        width: 1200,
        height: 630,
        alt: "Offbank Cannabis Payments",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Cannabis B2B Payments",
    description:
      "Stop getting debanked. Pay cannabis suppliers instantly in stablecoins. 1% flat, full audit trail.",
    images: ["/twitter-image?v=3"],
  },
};

export default function CannabisLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
