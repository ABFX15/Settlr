import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  Leaf,
  Sprout,
  Crosshair,
  Globe,
  Gamepad2,
  ShoppingBag,
} from "lucide-react";
import { Navbar } from "@/components/ui/Navbar";
import { Footer } from "@/components/ui/Footer";

export const metadata: Metadata = {
  title: "Industries | Offbank",
  description:
    "Stablecoin payments for businesses banks won't serve - cross-border wholesale, high-risk e-commerce, iGaming, CBD, hemp, firearms, and cannabis. Cross-border payments, payouts, and invoicing. Non-custodial.",
  alternates: { canonical: "/industries" },
};

// The verticals we lead with - cross-border trade first.
const primaryIndustries = [
  {
    href: "/industries/international-wholesale",
    icon: Globe,
    title: "International Wholesale",
    desc: "Cross-border B2B settlement without SWIFT. Pay overseas suppliers and get paid by foreign buyers in stablecoins, by invoice or payout, with cash-out to local bank rails on either side. Seconds instead of days, weekends included.",
    points: ["Cross-border supplier payments", "B2B invoicing", "Local cash-out"],
  },
  {
    href: "/industries/high-risk-ecommerce",
    icon: ShoppingBag,
    title: "High-Risk E-Commerce",
    desc: "Supplier payments and wholesale invoicing for online businesses payment processors drop - vape hardware, smoke-shop, kratom, nutra, adult and 2A gear. Pay manufacturers abroad, bill wholesale buyers, cash out locally. No chargebacks, global by default.",
    points: ["Cross-border supplier payments", "B2B invoicing for wholesale", "No chargebacks"],
  },
  {
    href: "/industries/igaming",
    icon: Gamepad2,
    title: "iGaming & Online Gaming",
    desc: "Instant stablecoin player payouts in under a second, plus cross-border affiliate and supplier settlement. No card processor to freeze you, no rolling reserves, no disputes weeks later. Fast withdrawals become your retention edge.",
    points: ["Instant player payouts", "Affiliate payouts", "No processor freezes"],
  },
];

// The wider restricted-commerce market we also serve (secondary to the above).
const alsoServing = [
  {
    href: "/industries/cbd-hemp",
    icon: Sprout,
    title: "CBD & Hemp",
    desc: "Hemp-derived cannabinoids, kratom, kava, botanicals.",
  },
  {
    href: "/industries/firearms",
    icon: Crosshair,
    title: "Firearms & Ammunition",
    desc: "FFLs, ammo manufacturers, and 2A retail.",
  },
  {
    href: "/industries/cannabis",
    icon: Leaf,
    title: "Cannabis & Wholesalers",
    desc: "State-legal cannabis operators. LeafLink-native.",
  },
];

export default function IndustriesHubPage() {
  return (
    <main className="bg-white text-[#171717]">
      <Navbar />

      <section className="relative overflow-hidden bg-[#0b0f0c] pt-32 pb-20">
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "radial-gradient(ellipse 60% 50% at 50% 30%, rgba(43, 92, 255,0.18) 0%, transparent 60%)",
          }}
        />
        <div className="relative z-10 mx-auto max-w-[1100px] px-6 text-center">
          <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-[#2b5cff]/30 bg-[#2b5cff]/10 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-[#2b5cff]">
            Industries we serve
          </p>
          <h1 className="text-[40px] font-extrabold leading-[1.08] tracking-tight text-white sm:text-[56px]">
            Built for commerce banks won&apos;t touch.
          </h1>
          <p className="mx-auto mt-6 max-w-2xl text-[18px] leading-[1.6] text-white/75">
            We lead with cross-border wholesale, then online businesses payment
            processors drop, and iGaming. Non-custodial stablecoin settlement with
            off-ramp to local currency - cross-border payments, invoicing, and
            instant payouts in one rail.
          </p>
        </div>
      </section>

      {/* Primary verticals - the focus */}
      <section className="bg-white py-20">
        <div className="mx-auto max-w-[1100px] px-6">
          <div className="grid gap-6 md:grid-cols-3">
            {primaryIndustries.map(({ href, icon: Icon, title, desc, points }) => (
              <Link
                key={href}
                href={href}
                className="group relative flex flex-col rounded-2xl border border-[#eee] bg-[#fafafa] p-8 transition hover:-translate-y-0.5 hover:border-[#2b5cff]/40 hover:bg-white hover:shadow-lg"
              >
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#2b5cff]/10">
                  <Icon className="h-6 w-6 text-[#2b5cff]" />
                </div>
                <h2 className="mt-5 text-2xl font-bold">{title}</h2>
                <p className="mt-3 text-[15px] leading-relaxed text-[#5c5c5c]">
                  {desc}
                </p>
                <ul className="mt-5 flex flex-wrap gap-2">
                  {points.map((p) => (
                    <li
                      key={p}
                      className="rounded-full bg-[#2b5cff]/10 px-3 py-1 text-[12px] font-semibold text-[#027a48]"
                    >
                      {p}
                    </li>
                  ))}
                </ul>
                <span className="mt-6 inline-flex items-center gap-1 text-sm font-semibold text-[#2b5cff]">
                  See how it works
                  <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" />
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Secondary - the wider restricted-commerce market we also serve */}
      <section className="bg-white pb-20">
        <div className="mx-auto max-w-[1100px] px-6">
          <p className="mb-6 text-sm font-semibold uppercase tracking-wider text-[#98a2b3]">
            Also serving the wider restricted-commerce market
          </p>
          <div className="grid gap-4 sm:grid-cols-3">
            {alsoServing.map(({ href, icon: Icon, title, desc }) => (
              <Link
                key={href}
                href={href}
                className="group flex flex-col rounded-xl border border-[#eee] bg-[#fafafa] p-5 transition hover:border-[#2b5cff]/40 hover:bg-white hover:shadow-md"
              >
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#2b5cff]/10">
                  <Icon className="h-4.5 w-4.5 text-[#2b5cff]" />
                </div>
                <h3 className="mt-4 text-base font-bold">{title}</h3>
                <p className="mt-1.5 flex-1 text-[13px] leading-relaxed text-[#5c5c5c]">
                  {desc}
                </p>
                <span className="mt-4 inline-flex items-center gap-1 text-[13px] font-semibold text-[#2b5cff]">
                  Learn more
                  <ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" />
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="bg-[#f6f6f6] py-20">
        <div className="mx-auto max-w-[820px] px-6 text-center">
          <h2 className="text-[28px] font-extrabold leading-tight tracking-tight sm:text-[36px]">
            Don&apos;t see your category?
          </h2>
          <p className="mt-3 text-[15px] leading-relaxed text-[#5c5c5c]">
            If banks treat you as &quot;high-risk&quot;, Offbank probably fits.
            Reach out and we&apos;ll tell you straight whether we can support
            your flow.
          </p>
          <Link
            href="mailto:adam@settlr.dev"
            className="mt-7 inline-flex items-center gap-2 rounded-full bg-[#2b5cff] px-7 py-3.5 text-sm font-bold text-white shadow-lg transition hover:-translate-y-0.5 hover:brightness-110"
          >
            Talk to us
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>

      <Footer />
    </main>
  );
}
