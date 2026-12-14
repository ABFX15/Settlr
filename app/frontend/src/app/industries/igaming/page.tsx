import type { Metadata } from "next";
import IGamingClient from "./Client";

export const metadata: Metadata = {
  title: "iGaming Payments - Instant Stablecoin Deposits & Payouts | Offbank",
  description:
    "Stablecoin payment infrastructure for iGaming: crypto deposits at checkout and instant player withdrawals by email or wallet. 1% flat, no chargebacks, no processor to freeze you.",
  alternates: { canonical: "/industries/igaming" },
  robots: { index: true, follow: true },
  openGraph: {
    title: "iGaming Payments - Instant Stablecoin Deposits & Payouts",
    description:
      "Crypto deposits + instant stablecoin payouts for online gaming. 1% flat, no chargebacks, global by default.",
    url: "https://offbankpay.com/industries/igaming",
  },
};

export default function IGamingPage() {
  return <IGamingClient />;
}
