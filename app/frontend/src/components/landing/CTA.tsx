"use client";

import { motion } from "framer-motion";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { t, spring } from "./shared";

export function CTA() {
  return (
    <section className="px-3 pb-3 pt-10 sm:px-6 sm:pb-6" style={{ background: t.bg }}>
      <div
        className="relative mx-auto max-w-[1400px] overflow-hidden rounded-[6px] px-6 py-20 sm:px-16 sm:py-28"
        style={{ background: t.cardBg }}
      >
        {/* dotted field fading in from the right */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-y-0 right-0 hidden w-[55%] md:block"
          style={{
            backgroundImage:
              "radial-gradient(rgba(23,23,23,0.32) 1.2px, transparent 1.2px)",
            backgroundSize: "14px 14px",
            maskImage:
              "radial-gradient(circle 340px at 70% 50%, #000 55%, transparent 100%)",
            WebkitMaskImage:
              "radial-gradient(circle 340px at 70% 50%, #000 55%, transparent 100%)",
          }}
        />

        <motion.div
          className="relative z-10 max-w-[560px]"
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-80px" }}
          transition={spring}
        >
          <h2
            className="text-balance text-[36px] font-normal leading-[1.06] tracking-[-0.04em] sm:text-[56px]"
            style={{ fontFamily: t.sans, color: t.ink }}
          >
            The rail they can&apos;t freeze.
          </h2>
          <p
            className="mt-5 max-w-[440px] text-pretty text-[16px] leading-[1.6]"
            style={{ color: t.bodyLight }}
          >
            Accept, invoice, and pay out in stablecoins at 1%. Instant finality, cash
            out to USD whenever. Built for the businesses banks won&apos;t serve.
          </p>

          <div className="mt-9 flex flex-wrap items-center gap-x-7 gap-y-4">
            <Link href="/onboarding" className="btn-ink group">
              Get started
              <ArrowUpRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </Link>
            <Link href="/demo" className="link-underline">
              Contact us
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
