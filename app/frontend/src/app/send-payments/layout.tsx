import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Cross-Border Payments on Stablecoin Rails",
  description:
    "Pay suppliers and partners in any country in USDC, USDT, or USDG. Settles in seconds, non-custodial, with off-ramp to local bank rails.",
  alternates: { canonical: "/send-payments" },
  openGraph: {
    type: "website",
    locale: "en_US",
    url: "https://offbankpay.com/send-payments",
    siteName: "Offbank",
    title: "Cross-Border Payments on Stablecoin Rails",
    description:
      "Pay suppliers and partners in any country in stablecoins. Settles in seconds, non-custodial.",
    images: [
      {
        url: "/opengraph-image?v=3",
        width: 1200,
        height: 630,
        alt: "Offbank - Cross-Border Payments",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Cross-Border Payments on Stablecoin Rails",
    description:
      "Cross-border payments on stablecoin rails. Settles in seconds, non-custodial.",
    images: ["/twitter-image?v=3"],
  },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
