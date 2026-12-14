"use client";

import { CreditCard, ShieldCheck, Globe, FileText } from "lucide-react";
import {
  IndustryTemplate,
  type IndustryConfig,
} from "@/components/industry/IndustryTemplate";

const config: IndustryConfig = {
  slug: "high-risk-ecommerce",
  eyebrow: "High-Risk E-Commerce",
  title: "The payment rail processors can't take away.",
  subhead:
    "Vape hardware, smoke-shop gear, kratom, nutra, adult, replica, 2A accessories - you sell a legal product worldwide, and payment processors still drop you, hold your money, and eat your margin with chargebacks. Offbank lets you pay overseas suppliers and get paid by wholesale buyers in stablecoins: invoice or payout, settled to your wallet in under a second, with cash-out to local bank rails and no processor left to freeze you.",
  heroStats: [
    { value: "<1s", label: "Settlement to your wallet" },
    { value: "24/7", label: "Settlement, weekends included" },
    { value: "0", label: "Chargebacks - payments are final" },
  ],
  problems: [
    {
      title: "Stripe, PayPal & other mainstream processors ban your category",
      desc: "Vape, smoke accessories, kratom, nutra, CBD-adjacent, adult and 2A gear get flagged as prohibited. Accounts get shut off mid-season with your balance held for 90-180 days.",
    },
    {
      title: "High-risk processors bleed your margin",
      desc: "The processors that will take you charge 5-15%, hold rolling reserves, and add per-transaction penalties. On thin-margin hardware that's the difference between profit and loss.",
    },
    {
      title: "Chargebacks and 'friendly fraud' pile up",
      desc: "Card customers dispute weeks later - 'didn't recognize the charge.' You eat the product, the refund, and a fee, and your dispute ratio gets you deboarded.",
    },
    {
      title: "Cross-border suppliers and buyers are slow to settle",
      desc: "Your manufacturers and wholesale buyers are global; your bank rails aren't. Wires take days, correspondent banks deduct in transit, and FX spreads cost you 3-4% on the way through.",
    },
  ],
  solutions: [
    {
      title: "Pay suppliers across borders",
      desc: "Send stablecoins to a manufacturer or distributor in another country and it lands in seconds, not days. They cash out to their local bank on their own schedule. No wire cut-offs, no category review, no processor onboarding.",
      icon: CreditCard,
    },
    {
      title: "No chargebacks, ever",
      desc: "On-chain payments are final on confirmation. A paid order can't be clawed back weeks later, so friendly fraud disappears and your dispute ratios stop being a liability.",
      icon: ShieldCheck,
    },
    {
      title: "B2B invoicing for wholesale",
      desc: "Bill your wholesale buyers with stablecoin invoices. Email the invoice, they pay on-chain, and it reconciles itself - net-terms without the 90-day processor reserve or the wire delays.",
      icon: FileText,
    },
    {
      title: "Get paid from anywhere, cash out locally",
      desc: "A stablecoin payment clears from a buyer in Berlin exactly like one in Denver - same speed, no declined international cards, no FX spread eating the sale. Off-ramp to USD and local bank rails on your own schedule.",
      icon: Globe,
    },
  ],
  useCases: [
    "Vaporizer & dry-herb hardware brands paying overseas manufacturers",
    "Smoke-shop and headshop distributors invoicing wholesale buyers",
    "Kratom, kava & botanical brands settling with suppliers",
    "Nutraceuticals, peptides & supplements flagged as high-risk",
    "Adult product brands paying creators and affiliates across borders",
    "Firearms accessories, optics & 2A gear (non-FFL items)",
  ],
  complianceBullets: [
    "Optional counterparty KYC for regulated SKUs (Sumsub) - age / ID checks",
    "OFAC / sanctions wallet screening on incoming payments (Range)",
    "Full on-chain receipt for every invoice and payout - timestamped and signed",
    "Non-custodial: funds settle to your wallet, never pooled with ours",
    "Merchant KYB so your bank and off-ramp partner stay comfortable",
    "Exportable audit trail for chargeback-free reconciliation",
  ],
  faqs: [
    {
      q: "Do my buyers and suppliers need a crypto wallet?",
      a: "No. They can use any wallet they already have, and first-timers claim by email link and are walked into a managed wallet - the crypto layer stays invisible. They can cash out to their local bank whenever they want.",
    },
    {
      q: "How do I bill a wholesale buyer?",
      a: "Create an invoice with the amount and due date and send it by email. The buyer pays in stablecoins, the payment is confirmed on-chain, and the invoice is marked paid automatically before you ship.",
    },
    {
      q: "How do I get the money into my bank account?",
      a: "Use the off-ramp to convert your stablecoin balance to local currency and send it to your bank over local rails. You choose when - there is no hold and no reserve.",
    },
    {
      q: "Is Offbank a payment processor or money transmitter?",
      a: "No. Offbank is non-custodial infrastructure - stablecoins move wallet-to-wallet and we never hold them. You keep responsibility for your product's legality in each market; we give you the invoicing, payouts, screening, and audit trail.",
    },
  ],
};

export default function HighRiskEcommerceClient() {
  return <IndustryTemplate config={config} />;
}
