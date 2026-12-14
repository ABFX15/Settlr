import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Documentation, Settlement API Reference",
  description:
    "Integrate Offbank non-custodial stablecoin settlement in under 30 minutes. REST API, SDK, and webhooks for cross-border payments on Solana.",
  keywords: [
    "settlement API documentation",
    "dollar stablecoin settlement API",
    "stablecoin settlement API",
    "Solana settlement integration",
    "non-custodial settlement API",
    "B2B payment API",
  ],
  alternates: { canonical: "/docs" },
  openGraph: {
    type: "website",
    locale: "en_US",
    siteName: "Offbank",
    title: "Offbank Docs, Settlement API Reference",
    description:
      "REST API, SDK, and webhooks for non-custodial cross-border stablecoin payments. Integrate in under 30 minutes.",
    url: "https://offbankpay.com/docs",
    images: [
      {
        url: "/opengraph-image?v=3",
        width: 1200,
        height: 630,
        alt: "Offbank Documentation",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Offbank Docs, Settlement API Reference",
    description:
      "Integrate non-custodial stablecoin settlement in under 30 minutes. REST API, SDK, webhooks.",
    images: ["/twitter-image?v=3"],
  },
};

export default function DocsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      {/* SSR-visible content for crawlers, the client page renders over this */}
      <div className="sr-only" aria-hidden="true">
        <h1>Offbank Documentation, Settlement API Reference</h1>
        <p>
          Integrate Offbank non-custodial stablecoin settlement in under 30 minutes.
          REST API, SDK, and webhooks for cross-border payments on Solana.
          Topics include: Getting Started, Invoices &amp; Payouts, Dashboard,
          REST API reference, Webhooks, and Troubleshooting.
        </p>
      </div>
      {children}
    </>
  );
}
