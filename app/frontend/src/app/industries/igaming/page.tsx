import type { Metadata } from "next";
import IGamingClient from "./Client";

export const metadata: Metadata = {
  title: "iGaming Payments - Instant Stablecoin Payouts | Offbank",
  description:
    "Stablecoin payment infrastructure for iGaming: instant player withdrawals by email or wallet and cross-border affiliate payouts. No chargebacks, no processor to freeze you.",
  alternates: { canonical: "/industries/igaming" },
  robots: { index: true, follow: true },
  openGraph: {
    title: "iGaming Payments - Instant Stablecoin Payouts",
    description:
      "Instant stablecoin payouts for online gaming. No chargebacks, global by default.",
    url: "https://offbankpay.com/industries/igaming",
  },
};

export default function IGamingPage() {
  return <IGamingClient />;
}
