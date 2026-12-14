"use client";

import { motion, useReducedMotion } from "framer-motion";
import Link from "next/link";
import { ArrowUpRight, Check } from "lucide-react";
import { t, spring } from "./shared";
import { PaymentGlobe } from "./PaymentGlobe";

const proof = [
  "Settles in under a second",
  "Non-custodial, you hold the keys",
];

const headline = "The payment rail nobody can shut off.";

/* Flat stat tiles under the stage. */
const marqueeStats = [
  { value: "<1s", label: "settlement finality" },
  { value: "190+", label: "countries you can pay" },
  { value: "0", label: "chargebacks, ever" },
  { value: "$0", label: "frozen by a bank" },
  { value: "24/7", label: "instant stablecoin payouts" },
];

export function Hero() {
  const reduceMotion = useReducedMotion();

  const rise = (delay: number) =>
    reduceMotion
      ? {}
      : {
          initial: { opacity: 0, y: 16 },
          animate: { opacity: 1, y: 0 },
          transition: { ...spring, delay },
        };

  return (
    <section className="relative" style={{ backgroundColor: t.bg }}>
      <div className="mx-auto max-w-[1100px] px-6 pb-16 pt-32 text-center sm:pb-20 sm:pt-40">
        <motion.div {...rise(0)} className="mb-7 flex justify-center">
          <Link
            href="/demo"
            className="group inline-flex items-center gap-2.5 whitespace-nowrap text-[10.5px] uppercase tracking-[0.12em] transition-colors sm:text-[12px] sm:tracking-[0.14em]"
            style={{ fontFamily: "var(--font-jetbrains), monospace", color: t.bodyLight }}
          >
            <span className="relative flex h-2 w-2 items-center justify-center">
              <span
                className="absolute inline-flex h-2 w-2 animate-ping rounded-full opacity-70"
                style={{ background: t.green }}
              />
              <span className="relative inline-flex h-2 w-2 rounded-full" style={{ background: t.green }} />
            </span>
            <span className="transition-colors group-hover:text-[#171717]">
              Live on Solana · instant stablecoin settlement
            </span>
          </Link>
        </motion.div>

        <h1
          className="mx-auto max-w-[820px] text-balance text-[clamp(2.5rem,6.4vw,72px)] font-normal leading-[1.04] tracking-[-0.045em]"
          style={{ fontFamily: t.sans, color: t.ink }}
        >
          {reduceMotion
            ? headline
            : headline.split(/(\s+)/).map((tok, wi) =>
                /^\s+$/.test(tok) ? (
                  tok
                ) : (
                  <span
                    key={wi}
                    className="char-blur-in inline-block"
                    style={{ animationDelay: `${0.12 + (wi / 2) * 0.07}s` }}
                  >
                    {tok}
                  </span>
                ),
              )}
        </h1>

        <motion.p
          {...rise(0.12)}
          className="mx-auto mt-6 max-w-[520px] text-pretty text-[16px] leading-[1.55] sm:text-[17px]"
          style={{ color: t.bodyLight }}
        >
          Accept, invoice, and pay out in stablecoins at 1%. You hold the keys, so no
          bank, processor, or partner can freeze you.
        </motion.p>

        <motion.div
          {...rise(0.18)}
          className="mt-9 flex flex-wrap items-center justify-center gap-x-7 gap-y-4"
        >
          <Link href="/onboarding" className="btn-ink group">
            Get started
            <ArrowUpRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
          </Link>
          <Link href="/demo" className="link-underline">
            Watch demo
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </motion.div>
      </div>

      {/* dark stage — lit globe with payments moving across it */}
      <motion.div {...rise(0.24)} className="mx-auto max-w-[1400px] px-3 sm:px-6">
        <div className="relative h-[560px] overflow-hidden rounded-[6px] bg-[#0e0e0e] sm:h-[680px]">
          {/* soft blue light from below, behind the globe */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 bottom-0 h-[70%]"
            style={{
              background:
                "radial-gradient(ellipse 60% 70% at 50% 100%, rgba(43, 92, 255, 0.22), transparent 70%)",
            }}
          />
          <div className="absolute inset-x-0 top-[210px] sm:top-[190px]">
            <PaymentGlobe />
          </div>
          {/* fade the globe out toward the stage floor */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 bottom-0 h-40"
            style={{ background: "linear-gradient(to top, #0e0e0e 10%, transparent)" }}
          />

          <div className="relative z-10 px-6 pt-14 text-center sm:pt-20">
            <h2
              className="mx-auto max-w-[620px] text-balance text-[32px] font-normal leading-[1.08] tracking-[-0.035em] sm:text-[48px]"
              style={{ color: "#ffffff", fontFamily: t.sans }}
            >
              Money that moves like the internet does.
            </h2>
            <p className="mx-auto mt-4 max-w-[440px] text-pretty text-[15px] leading-[1.6] text-[#b5b5b5]">
              Pay and get paid across 190+ countries. Every transfer settles
              on-chain in under a second, day or night.
            </p>
          </div>

          <div className="absolute inset-x-0 bottom-6 z-10 flex flex-wrap items-center justify-center gap-x-7 gap-y-2 px-6">
            {proof.map((item) => (
              <span
                key={item}
                className="inline-flex items-center gap-1.5 text-[13px] text-white/70"
              >
                <Check className="h-3.5 w-3.5 text-[#5c85ff]" strokeWidth={2.5} />
                {item}
              </span>
            ))}
          </div>
        </div>
      </motion.div>

      {/* stat tiles */}
      <div className="mx-auto mt-3 grid max-w-[1400px] grid-cols-2 gap-3 px-3 sm:px-6 md:grid-cols-5">
        {marqueeStats.map((s) => (
          <div
            key={s.label}
            className="flex min-h-[148px] flex-col justify-between rounded-[6px] p-5"
            style={{ background: t.cardBg }}
          >
            <span
              className="text-[34px] font-normal leading-none tracking-[-0.04em] tabular-nums"
              style={{ color: t.ink }}
            >
              {s.value}
            </span>
            <span className="text-[13px] leading-snug" style={{ color: t.bodyLight }}>
              {s.label.charAt(0).toUpperCase() + s.label.slice(1)}
            </span>
          </div>
        ))}
      </div>

      <p className="sr-only">
        Offbank is stablecoin payment infrastructure for businesses banks won&apos;t
        reliably serve: high-risk e-commerce, iGaming, cross-border, and cannabis
        merchants. Accept payments via a drop-in checkout, invoicing, or a POS
        terminal, send instant payouts to anyone by email, and cash out to USD,
        all through one API and dashboard. When traditional processors freeze
        accounts, Offbank keeps settling: under a second, 1% flat, non-custodial,
        built on Solana.
      </p>
    </section>
  );
}
