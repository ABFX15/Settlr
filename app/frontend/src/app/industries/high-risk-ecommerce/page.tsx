import type { Metadata } from "next";
import HighRiskEcommerceClient from "./Client";

export const metadata: Metadata = {
  title: "High-Risk E-Commerce - Stablecoin Payments | Offbank",
  description:
    "Stablecoin supplier payments and wholesale invoicing for businesses Stripe won't serve: vape hardware, smoke-shop, kratom, nutra, adult and 2A gear. No chargebacks, settles worldwide in under a second.",
  alternates: { canonical: "/industries/high-risk-ecommerce" },
  openGraph: {
    title: "High-Risk E-Commerce - Stablecoin Payments",
    description:
      "Stablecoin supplier payments and invoicing for high-risk online businesses. No chargebacks, global by default.",
    url: "https://offbankpay.com/industries/high-risk-ecommerce",
  },
};

export default function HighRiskEcommercePage() {
  return <HighRiskEcommerceClient />;
}
