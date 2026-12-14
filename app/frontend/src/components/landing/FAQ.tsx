"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Plus } from "lucide-react";
import { t, spring, springFast } from "./shared";
import { SectionHeader } from "./SectionHeader";

const faqs = [
  {
    q: "What is Offbank?",
    a: "Cross-border payment infrastructure on stablecoin rails. Businesses and institutions on-ramp from local currency, pay suppliers and partners in other countries in seconds, and off-ramp to a local bank account.",
  },
  {
    q: "Which stablecoins do you support?",
    a: "USDC, USDT, and USDG on Solana. You choose which ones you accept, and every payment settles in the stablecoin it was priced in.",
  },
  {
    q: "How do on-ramp and off-ramp work?",
    a: "Licensed partners convert between local currency and stablecoins. You fund from your bank, and recipients can cash out to a local bank account through local payout methods such as ACH, wire, and SEPA.",
  },
  {
    q: "Do recipients need a crypto wallet?",
    a: "No. Recipients get an email with a claim link. They click it and receive their payment. No wallet, no app download, no crypto knowledge required.",
  },
  {
    q: "How is this different from an international wire?",
    a: "A wire moves through correspondent banks during banking hours and can take days to arrive. An Offbank payment settles on-chain in seconds, any day of the week, with a public record of the transfer.",
  },
  {
    q: "Who controls the funds?",
    a: "You do. Offbank is non-custodial. Funds move peer-to-peer between multisig vaults that you and your counterparty control.",
  },
];

function FAQItem({ q, a, index }: { q: string; a: string; index: number }) {
  const [open, setOpen] = useState(false);

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-30px" }}
      transition={{ ...spring, delay: index * 0.05 }}
      className="border-b"
      style={{ borderColor: t.hair }}
    >
      <button
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-4 py-5 text-left"
      >
        <span
          className="text-[16px] font-medium leading-snug"
          style={{ color: t.ink, fontFamily: t.sans }}
        >
          {q}
        </span>
        <motion.div
          animate={{ rotate: open ? 45 : 0 }}
          transition={springFast}
          className="flex h-8 w-8 shrink-0 items-center justify-center"
        >
          <Plus className="h-4 w-4" style={{ color: t.ink }} strokeWidth={1.5} />
        </motion.div>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ ...spring, opacity: { duration: 0.15 } }}
          >
            <p
              className="max-w-[60ch] pb-6 pr-10 text-[15px] leading-relaxed"
              style={{ color: t.bodyLight }}
            >
              {a}
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

export function FAQ() {
  return (
    <section className={t.sectionPy} style={{ background: t.bg }}>
      <div className="mx-auto grid max-w-[1200px] gap-12 px-6 lg:grid-cols-[1fr_1.15fr] lg:gap-20">
        <SectionHeader
          align="left"
          eyebrow="FAQ"
          title="Frequently asked questions"
          subtitle="Answers to the common questions about how Offbank settles, stays compliant, and keeps you in control of your funds."
        />
        <div className="border-t" style={{ borderColor: t.hair }}>
          {faqs.map((faq, i) => (
            <FAQItem key={faq.q} q={faq.q} a={faq.a} index={i} />
          ))}
        </div>
      </div>
    </section>
  );
}
