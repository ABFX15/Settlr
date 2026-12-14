import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  ShieldCheck,
  Landmark,
  ArrowRight,
} from "lucide-react";
import { Navbar } from "@/components/ui/Navbar";
import { Footer } from "@/components/ui/Footer";

export const metadata: Metadata = {
  title: "On-Ramp & Off-Ramp - Local Currency to Stablecoins and Back | Offbank",
  description:
    "Move between local currency and USDC, USDT, or USDG. Fund from your bank, settle across borders in seconds, and cash out to a local bank account through local payout methods.",
  alternates: { canonical: "/products/on-off-ramp" },
  openGraph: {
    title: "On-Ramp & Off-Ramp - Local Currency to Stablecoins and Back",
    description:
      "Fund from your bank, settle across borders in seconds, and cash out to a local bank account.",
    url: "https://offbankpay.com/products/on-off-ramp",
  },
};

const features = [
  {
    icon: ArrowDownToLine,
    title: "On-ramp from local currency",
    desc: "Convert local currency into USDC, USDT, or USDG through licensed partners. Funds land in a vault you control, ready to send.",
  },
  {
    icon: ArrowUpFromLine,
    title: "Off-ramp to a local bank",
    desc: "Cash out stablecoins to a bank account in local currency. You or your recipient choose when to convert, so nobody is forced to hold crypto.",
  },
  {
    icon: Landmark,
    title: "Local payout methods",
    desc: "Payouts go out over the rails each country already uses, such as ACH and wire, SEPA, Faster Payments, Pix, and SPEI, depending on the corridor.",
  },
  {
    icon: ShieldCheck,
    title: "Non-custodial in between",
    desc: "Between the ramps, funds sit in your own multisig vault. Conversion is handled by licensed partners; Offbank never holds your money.",
  },
];

const flow = [
  {
    step: "1",
    title: "Local currency in",
    desc: "Fund from your bank account. A licensed partner converts it to the stablecoin you choose.",
  },
  {
    step: "2",
    title: "Across the border in seconds",
    desc: "Send to a supplier, partner, or your own entity abroad. It settles on-chain, any day of the week.",
  },
  {
    step: "3",
    title: "Local currency out",
    desc: "The recipient holds stablecoins or cashes out to their local bank through a local payout method.",
  },
];

export default function OnOffRampPage() {
  return (
    <main className="bg-white text-[#101828]">
      <Navbar />

      <section className="relative overflow-hidden bg-[#0b0f0c] pt-36 pb-24">
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "radial-gradient(ellipse 60% 50% at 50% 30%, rgba(43, 92, 255,0.18) 0%, transparent 60%)",
          }}
        />
        <div className="relative z-10 mx-auto max-w-[900px] px-6 text-center">
          <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-[#2b5cff]/30 bg-[#2b5cff]/10 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-[#2b5cff]">
            On-Ramp &amp; Off-Ramp
          </p>
          <h1 className="text-[40px] font-extrabold leading-[1.08] tracking-tight text-white sm:text-[56px]">
            Local currency in. Local currency out.
          </h1>
          <p className="mx-auto mt-6 max-w-2xl text-[18px] leading-[1.6] text-white/75">
            Move between local currency and USDC, USDT, or USDG at each end of a
            cross-border payment. Fund from your bank, settle in seconds, and
            cash out to a local bank account through local payout methods.
          </p>
          <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/onboarding"
              className="inline-flex items-center gap-2 rounded-full bg-[#2b5cff] px-7 py-3.5 text-sm font-bold text-white shadow-lg transition hover:-translate-y-0.5 hover:brightness-110"
            >
              Get started
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/send-payments"
              className="inline-flex items-center gap-2 rounded-full border border-white/25 px-7 py-3.5 text-sm font-semibold text-white transition hover:border-white/50 hover:bg-white/[0.06]"
            >
              Cross-border payments
            </Link>
          </div>
        </div>
      </section>

      <section className="py-20">
        <div className="mx-auto max-w-[1100px] px-6">
          <div className="grid gap-5 sm:grid-cols-2">
            {features.map(({ icon: Icon, title, desc }) => (
              <div
                key={title}
                className="rounded-2xl border border-[#eaecf0] bg-[#fafafa] p-6"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#2b5cff]/10">
                  <Icon className="h-5 w-5 text-[#2b5cff]" />
                </div>
                <h2 className="mt-5 text-lg font-bold">{title}</h2>
                <p className="mt-2 text-[14px] leading-relaxed text-[#5c5c5c]">
                  {desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="bg-[#f6f6f6] py-20">
        <div className="mx-auto max-w-[1100px] px-6">
          <h2 className="text-center text-[28px] font-extrabold tracking-tight sm:text-[36px]">
            One payment, three legs.
          </h2>
          <ol className="mt-10 grid gap-5 sm:grid-cols-3">
            {flow.map(({ step, title, desc }) => (
              <li
                key={step}
                className="rounded-2xl border border-[#eaecf0] bg-white p-6"
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#2b5cff] text-sm font-bold text-white">
                  {step}
                </span>
                <h3 className="mt-5 text-lg font-bold">{title}</h3>
                <p className="mt-2 text-[14px] leading-relaxed text-[#5c5c5c]">
                  {desc}
                </p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="py-20">
        <div className="mx-auto max-w-[820px] px-6 text-center">
          <h2 className="text-[28px] font-extrabold tracking-tight sm:text-[36px]">
            Start with one corridor.
          </h2>
          <p className="mt-3 text-[15px] text-[#5c5c5c]">
            Tell us where you send money from and where it needs to land. We
            will set up the ramps on both ends.
          </p>
          <Link
            href="/onboarding"
            className="mt-7 inline-flex items-center gap-2 rounded-full bg-[#2b5cff] px-7 py-3.5 text-sm font-bold text-white shadow-lg transition hover:-translate-y-0.5 hover:brightness-110"
          >
            Get started
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>

      <Footer />
    </main>
  );
}
