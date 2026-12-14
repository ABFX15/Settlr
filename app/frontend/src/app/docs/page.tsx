"use client";

import { useState, useEffect, Suspense, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Navbar } from "@/components/ui/Navbar";
import { Footer } from "@/components/ui/Footer";
import {
  Search,
  Book,
  Code2,
  Webhook,
  HelpCircle,
  Rocket,
  ExternalLink,
  Vault,
  Package,
} from "lucide-react";

const docsTabs = [
  { id: "quickstart", label: "Getting Started", icon: Rocket },
  { id: "sdk", label: "SDK Reference", icon: Package },
  { id: "invoices", label: "Invoices & Payments", icon: Book },
  { id: "dashboard", label: "Dashboard", icon: Vault },
  { id: "api", label: "REST API", icon: Code2 },
  { id: "webhooks", label: "Webhooks", icon: Webhook },
  { id: "troubleshooting", label: "Troubleshooting", icon: HelpCircle },
];

type TabId =
  | "quickstart"
  | "sdk"
  | "invoices"
  | "dashboard"
  | "api"
  | "webhooks"
  | "troubleshooting";

export default function DocsPage() {
  return (
    <Suspense>
      <DocsPageInner />
    </Suspense>
  );
}

function DocsPageInner() {
  const searchParams = useSearchParams();
  const initialTab: TabId = (searchParams.get("tab") as TabId) || "quickstart";
  const [activeTab, setActiveTab] = useState<TabId>(initialTab);
  const [searchQuery, setSearchQuery] = useState("");

  useEffect(() => {
    const tab = searchParams.get("tab");
    if (tab && docsTabs.some((t) => t.id === tab)) {
      setActiveTab(tab as TabId);
    }
  }, [searchParams]);

  return (
    <>
      <Navbar />
      <div className="min-h-screen bg-[#FFFFFF] text-[#171717] pt-16">
        <div className="flex">
          {/* Sidebar */}
          <aside className="hidden lg:block fixed left-0 top-16 bottom-0 w-64 border-r border-[#dedede] bg-[#f2f2f2] overflow-y-auto">
            <div className="p-4">
              {/* Search */}
              <div className="relative mb-6">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#8a8a8a]" />
                <input
                  type="text"
                  placeholder="Search docs..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full rounded-lg border border-[#dedede] bg-[#f2f2f2] py-2 pl-10 pr-4 text-sm text-[#171717] placeholder:text-[#8a8a8a] focus:border-[#3B82F6]/50 focus:outline-none"
                />
              </div>

              {/* Navigation */}
              <nav className="space-y-1">
                {docsTabs.map((tab) => {
                  const Icon = tab.icon;
                  const isActive = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      onClick={() => setActiveTab(tab.id as typeof activeTab)}
                      className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-all ${
                        isActive
                          ? "bg-[#2b5cff]/10 text-[#2b5cff]"
                          : "text-[#5c5c5c] hover:bg-[#f2f2f2] hover:text-[#171717]"
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                      {tab.label}
                    </button>
                  );
                })}
              </nav>

              {/* External Links */}
              <div className="mt-8 border-t border-[#dedede] pt-6">
                <p className="mb-3 text-xs font-semibold uppercase text-[#8a8a8a]">
                  Resources
                </p>
                <div className="space-y-1">
                  <a
                    href="https://github.com/ABFX15/x402-hack-payment"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-[#5c5c5c] hover:bg-[#f2f2f2] hover:text-[#171717]"
                  >
                    GitHub
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </div>
            </div>
          </aside>

          {/* Main Content */}
          <main className="flex-1 lg:ml-64">
            <div className="max-w-4xl mx-auto px-6 py-12">
              {/* Hero */}
              <div className="mb-10">
                <h1 className="text-4xl font-bold mb-4">Documentation</h1>
                <p className="text-xl text-[#5c5c5c]">
                  Invoice in stablecoins, send cross-border payouts, and cash
                  out to local currency - from the SDK, the REST API, or the
                  dashboard. Pick a section to get going.
                </p>
                <p className="mt-4 text-sm text-[#8a8a8a]">
                  Building an integration?{" "}
                  <Link
                    href="/developers"
                    className="text-[#2b5cff] font-medium hover:underline"
                  >
                    See the developer docs →
                  </Link>
                </p>
              </div>

              {/* Mobile Navigation Tabs */}
              <div className="flex gap-1 mb-8 border-b border-[#dedede] overflow-x-auto lg:hidden">
                {docsTabs.map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id as typeof activeTab)}
                    className={`px-4 py-3 text-sm font-medium whitespace-nowrap transition-colors ${
                      activeTab === tab.id
                        ? "text-[#2b5cff] border-b-2 border-[#2b5cff]"
                        : "text-[#8a8a8a] hover:text-[#171717]"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* Content */}
              <div className="prose prose-invert max-w-none">
                {activeTab === "quickstart" && <QuickStartContent />}
                {activeTab === "sdk" && <SdkContent />}
                {activeTab === "invoices" && <InvoicesContent />}
                {activeTab === "dashboard" && <DashboardContent />}
                {activeTab === "api" && <APIContent />}
                {activeTab === "webhooks" && <WebhooksContent />}
                {activeTab === "troubleshooting" && <TroubleshootingContent />}
              </div>
            </div>
          </main>
        </div>
      </div>
      <div className="lg:ml-64">
        <Footer />
      </div>
    </>
  );
}

/* ═══════════════════════════════════════════════════════════
   GETTING STARTED
   ═══════════════════════════════════════════════════════════ */

function QuickStartContent() {
  return (
    <div className="space-y-8">
      <section>
        <h2 className="text-2xl font-bold mb-4">Get started</h2>
        <p className="text-[#8a8a8a] mb-6">
          Offbank is non-custodial stablecoin infrastructure for cross-border
          B2B payments. Invoice customers abroad, pay suppliers and partners
          by email, and cash out to local currency through local bank rails.
          Funds settle to a vault you control, in seconds.
        </p>

        {/* Two ways to integrate */}
        <h3 className="text-xl font-semibold mb-4">Two ways to integrate</h3>
        <div className="grid md:grid-cols-2 gap-4 mb-12">
          <div className="rounded-xl border border-[#dedede] p-5">
            <span className="text-2xl">⚡</span>
            <h4 className="font-semibold mt-3 mb-1">SDK / REST API</h4>
            <p className="text-sm text-[#8a8a8a]">
              <code className="font-mono text-[12px]">@offbank/sdk</code> for
              invoices, payouts, and webhook verification. Best for backends
              and automated payment runs.
            </p>
          </div>
          <div className="rounded-xl border border-[#dedede] p-5">
            <span className="text-2xl">🧾</span>
            <h4 className="font-semibold mt-3 mb-1">Dashboard</h4>
            <p className="text-sm text-[#8a8a8a]">
              Create invoices, pay suppliers, approve payments from your
              multisig vault, and cash out - no code.
            </p>
          </div>
        </div>

        {/* Get an API key */}
        <div className="rounded-xl border border-[#2b5cff]/20 bg-[#2b5cff]/[0.05] p-5 mb-10">
          <h3 className="text-lg font-semibold text-[#171717] mb-1">
            1. Get your API key
          </h3>
          <p className="text-sm text-[#8a8a8a]">
            Sign in, then go to{" "}
            <strong className="text-[#5c5c5c]">Settings → API keys</strong> and
            create a key (<code className="font-mono text-[12px]">sk_live_…</code>
            ). Grab your{" "}
            <strong className="text-[#5c5c5c]">Webhook signing secret</strong>{" "}
            from the same page. Keep both server-side - they can move money.
          </p>
        </div>

        {/* SDK quickstart */}
        <h3 className="text-xl font-semibold mb-3">2. Install the SDK</h3>
        <CodeBlock language="bash">{`npm install @offbank/sdk`}</CodeBlock>
        <p className="text-[#8a8a8a] text-sm mt-4 mb-3">
          Create an invoice - the buyer gets an email with a hosted pay page
          and pays in stablecoins:
        </p>
        <CodeBlock language="typescript">
          {`import { Offbank } from "@offbank/sdk";

const offbank = new Offbank({ apiKey: process.env.OFFBANK_API_KEY! });

const invoice = await offbank.invoices.create({
  buyerName: "Acme Imports GmbH",
  buyerEmail: "ap@acme-imports.example",
  lineItems: [
    { description: "Order #4421", quantity: 1, unitPrice: 47500 },
  ],
  dueDate: "2027-02-01",
  memo: "Net 30",
});

// The buyer was emailed this link - you can also share it yourself.
console.log(invoice.invoiceUrl);`}
        </CodeBlock>

        {/* Cross-border payout */}
        <h3 className="text-xl font-semibold mb-3 mt-10">
          3. Send a cross-border payout
        </h3>
        <p className="text-[#8a8a8a] text-sm mb-3">
          Pay a supplier, contractor, or partner anywhere by email. Payouts
          are funded from your Offbank treasury balance.
        </p>
        <CodeBlock language="typescript">
          {`await offbank.payouts.create({
  email: "finance@supplier.example",
  amount: 12500.0,
  currency: "USDT",          // "USDC" | "USDT" | "USDG" - defaults to USDC
  memo: "PO-2291",
});
// The recipient gets a claim link and receives the funds in seconds.`}
        </CodeBlock>

        {/* Webhook */}
        <h3 className="text-xl font-semibold mb-3 mt-10">
          4. Handle the webhook
        </h3>
        <p className="text-[#8a8a8a] text-sm mb-3">
          Add an endpoint under{" "}
          <strong className="text-[#5c5c5c]">Dashboard → Webhooks</strong> and
          verify every event before you act on it. See the SDK Reference tab
          for a complete handler.
        </p>
        <CodeBlock language="typescript">
          {`const ok = offbank.webhooks.verify(
  rawBody,                                  // the unparsed request body
  req.headers.get("X-Offbank-Signature"),
  process.env.OFFBANK_WEBHOOK_SECRET!,
  300,                                      // reject events older than 5 min
);`}
        </CodeBlock>

        {/* Feature cards */}
        <div className="grid md:grid-cols-3 gap-6 mt-12">
          <FeatureCard
            icon="⚡"
            title="Instant settlement"
            description="Stablecoins settle in seconds on Solana. No correspondent banks, no multi-day wires."
          />
          <FeatureCard
            icon="🛡️"
            title="Can't be frozen"
            description="Non-custodial - funds land in a vault only you control."
          />
          <FeatureCard
            icon="🏦"
            title="Local currency out"
            description="Cash out stablecoins to a bank account through local rails."
          />
        </div>
      </section>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════
   SDK REFERENCE
   ═══════════════════════════════════════════════════════════ */

function SdkParam({
  name,
  type,
  required,
  children,
}: {
  name: string;
  type: string;
  required?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:gap-4 py-2.5 border-b border-[#f2f2f2] last:border-0">
      <div className="flex items-baseline gap-2 sm:w-52 flex-shrink-0">
        <code className="font-mono text-[13px] text-[#171717]">{name}</code>
        {required ? (
          <span className="text-[10px] font-bold uppercase tracking-wide text-[#d92d20]">
            required
          </span>
        ) : (
          <span className="text-[10px] uppercase tracking-wide text-[#8a8a8a]">
            optional
          </span>
        )}
      </div>
      <div className="text-[13px] leading-relaxed text-[#8a8a8a]">
        <code className="font-mono text-[#027a48]">{type}</code>
        <span className="mx-1.5">-</span>
        {children}
      </div>
    </div>
  );
}

function SdkMethod({
  signature,
  lead,
  children,
}: {
  signature: string;
  lead: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="mt-12 scroll-mt-24">
      <div className="mb-3 inline-block rounded-lg bg-[#0d1117] px-3 py-1.5 font-mono text-[13px] text-[#e6edf3]">
        {signature}
      </div>
      <p className="text-[#5c5c5c] text-[15px] leading-relaxed mb-4">{lead}</p>
      {children}
    </div>
  );
}

function SdkContent() {
  return (
    <div className="space-y-6">
      <section>
        <h2 className="text-2xl font-bold mb-3">SDK reference</h2>
        <p className="text-[#8a8a8a] mb-6 leading-relaxed">
          <code className="font-mono text-[13px] text-[#5c5c5c]">
            @offbank/sdk
          </code>{" "}
          is a small, typed, dependency-free client for your backend. One class,{" "}
          <code className="font-mono text-[13px] text-[#5c5c5c]">Offbank</code>,
          with three things on it:{" "}
          <code className="font-mono text-[13px]">invoices</code>,{" "}
          <code className="font-mono text-[13px]">payouts</code>, and{" "}
          <code className="font-mono text-[13px]">webhooks</code>. Server-side
          only - your API key can move money.
        </p>

        {/* Install */}
        <h3 className="text-xl font-semibold mb-3 mt-8">Install</h3>
        <CodeBlock language="bash">{`npm install @offbank/sdk`}</CodeBlock>
        <p className="text-[13px] text-[#8a8a8a] mt-2">
          Requires Node 18+ (uses the built-in <code className="font-mono">fetch</code>).
        </p>

        {/* Initialize */}
        <h3 className="text-xl font-semibold mb-3 mt-8">Initialize</h3>
        <CodeBlock language="typescript">
          {`import { Offbank } from "@offbank/sdk";

const offbank = new Offbank({
  apiKey: process.env.OFFBANK_API_KEY!,   // from Settings → API keys
});`}
        </CodeBlock>
        <div className="mt-4 rounded-lg border border-[#dedede] p-4">
          <SdkParam name="apiKey" type="string" required>
            Your secret key (<code className="font-mono">sk_live_…</code> /{" "}
            <code className="font-mono">sk_test_…</code>). Never ship it to a
            browser.
          </SdkParam>
          <SdkParam name="baseUrl" type="string">
            API base URL. Defaults to{" "}
            <code className="font-mono">https://offbankpay.com</code>.
          </SdkParam>
          <SdkParam name="fetchImpl" type="typeof fetch">
            Custom fetch, for tests or older runtimes. Defaults to global{" "}
            <code className="font-mono">fetch</code>.
          </SdkParam>
        </div>

        {/* Full example */}
        <h3 className="text-xl font-semibold mb-3 mt-10">
          A complete example, end to end
        </h3>
        <p className="text-[#8a8a8a] text-sm mb-3 leading-relaxed">
          Two files: one bills a customer and pays a supplier, one handles the
          confirmation. This is the whole flow.
        </p>
        <CodeBlock language="typescript">
          {`// 1. payments.ts - invoice a customer, then pay a supplier abroad
import { Offbank } from "@offbank/sdk";
const offbank = new Offbank({ apiKey: process.env.OFFBANK_API_KEY! });

export async function billCustomer(orderId: string, total: number) {
  const invoice = await offbank.invoices.create({
    buyerName: "Acme Imports GmbH",
    buyerEmail: "ap@acme-imports.example",
    lineItems: [{ description: \`Order \${orderId}\`, quantity: 1, unitPrice: total }],
    dueDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    invoiceNumber: orderId,
  });
  return invoice.invoiceUrl;   // hosted pay page, also emailed to the buyer
}

export async function paySupplier(email: string, amount: number, po: string) {
  return offbank.payouts.create({ email, amount, currency: "USDC", memo: po });
}`}
        </CodeBlock>
        <CodeBlock language="typescript">
          {`// 2. app/api/offbank-webhook/route.ts - reconcile when Offbank confirms it
import { Offbank } from "@offbank/sdk";
const offbank = new Offbank({ apiKey: process.env.OFFBANK_API_KEY! });

export async function POST(req: Request) {
  const body = await req.text(); // RAW body - needed to verify the signature

  const ok = offbank.webhooks.verify(
    body,
    req.headers.get("X-Offbank-Signature"),
    process.env.OFFBANK_WEBHOOK_SECRET!,   // Settings → Webhook signing secret
    300,                                   // reject events older than 5 min
  );
  if (!ok) return new Response("bad signature", { status: 400 });

  const event = JSON.parse(body);
  if (event.event === "payment.completed") {
    // Offbank already verified this on-chain - safe to mark the invoice paid.
    await markPaid(event.data.paymentId, event.data.paymentSignature);
  }
  return Response.json({ received: true });
}`}
        </CodeBlock>

        {/* ── Method reference ── */}
        <div className="mt-14 mb-2 border-t border-[#dedede] pt-8">
          <h3 className="text-xl font-bold">Methods</h3>
        </div>

        {/* invoices.create */}
        <SdkMethod
          signature="offbank.invoices.create(params)"
          lead="Create an invoice and (by default) email the buyer a hosted stablecoin pay link. Built for cross-border B2B and net-terms billing."
        >
          <p className="text-[13px] font-semibold text-[#5c5c5c] mb-2">
            Parameters
          </p>
          <div className="rounded-lg border border-[#dedede] p-4 mb-4">
            <SdkParam name="buyerName" type="string" required>
              Who the invoice is for.
            </SdkParam>
            <SdkParam name="buyerEmail" type="string" required>
              Where the pay link is sent.
            </SdkParam>
            <SdkParam name="lineItems" type="LineItem[]" required>
              Each: <code className="font-mono">{`{ description, quantity, unitPrice }`}</code>.
              Line + invoice totals are computed for you.
            </SdkParam>
            <SdkParam name="dueDate" type="string | Date" required>
              ISO date or a <code className="font-mono">Date</code>.
            </SdkParam>
            <SdkParam name="buyerCompany" type="string">
              The buyer&apos;s company name.
            </SdkParam>
            <SdkParam name="taxRate" type="number">
              Tax rate applied to the invoice total.
            </SdkParam>
            <SdkParam name="memo / terms / invoiceNumber" type="string">
              Optional notes, terms, and a custom number.
            </SdkParam>
            <SdkParam name="sendEmail" type="boolean">
              Email the buyer immediately. Defaults to{" "}
              <code className="font-mono">true</code>.
            </SdkParam>
          </div>
          <CodeBlock language="typescript">
            {`const invoice = await offbank.invoices.create({
  buyerName: "Acme Imports GmbH",
  buyerEmail: "ap@acme-imports.example",
  lineItems: [
    { description: "Industrial fittings (pallet)", quantity: 10, unitPrice: 1200 },
  ],
  dueDate: "2027-02-01",
  memo: "Net 30",
});

console.log(invoice.invoiceUrl);   // hosted stablecoin pay page
// → { id, invoiceNumber: "INV-202701-7792", status: "sent", total: 12000,
//     buyerEmail, viewToken, invoiceUrl, createdAt }`}
          </CodeBlock>
        </SdkMethod>

        {/* invoices.list / get */}
        <SdkMethod
          signature="offbank.invoices.list(params)   ·   offbank.invoices.get(id)"
          lead="List your invoices (optionally filtered by status) or fetch one by id."
        >
          <CodeBlock language="typescript">
            {`const { invoices, count } = await offbank.invoices.list({
  status: "sent",   // draft | sent | viewed | paid | overdue | cancelled
  limit: 20,
});

const one = await offbank.invoices.get("inv_9hwbf9...");`}
          </CodeBlock>
        </SdkMethod>

        {/* payouts.create */}
        <SdkMethod
          signature="offbank.payouts.create(params)"
          lead="Send stablecoins to anyone by email - supplier payments, contractor and partner payouts, cross-border settlements. They claim with any wallet (or one we provision) and it settles in seconds. Payouts are funded from your treasury balance."
        >
          <div className="rounded-lg border border-[#dedede] p-4 mb-4">
            <SdkParam name="email" type="string" required>
              Recipient - they get a claim link.
            </SdkParam>
            <SdkParam name="amount" type="number" required>
              Amount in whole stablecoin units.
            </SdkParam>
            <SdkParam name="currency" type="string">
              <code className="font-mono">&quot;USDC&quot;</code>,{" "}
              <code className="font-mono">&quot;USDT&quot;</code> or{" "}
              <code className="font-mono">&quot;USDG&quot;</code>. Defaults to
              USDC.
            </SdkParam>
            <SdkParam name="memo / metadata" type="string / object">
              Optional reference shown on the claim + returned to you.
            </SdkParam>
          </div>
          <CodeBlock language="typescript">
            {`await offbank.payouts.create({
  email: "finance@supplier.example",
  amount: 12500.0,
  currency: "USDT",
  memo: "PO-2291",
});

// Pay a whole run in parallel:
await Promise.all(
  suppliers.map((s) => offbank.payouts.create({ email: s.email, amount: s.amount })),
);`}
          </CodeBlock>
        </SdkMethod>

        {/* webhooks.verify */}
        <SdkMethod
          signature="offbank.webhooks.verify(rawBody, signatureHeader, secret, toleranceSeconds?)"
          lead="Verify a webhook is genuinely from Offbank before you trust it. Returns true only if the HMAC-SHA256 signature matches (constant-time) and - if you pass a tolerance - the timestamp is fresh. Always pass the RAW request body, not a re-serialized object."
        >
          <div className="rounded-lg border border-[#dedede] p-4 mb-4">
            <SdkParam name="rawBody" type="string" required>
              The exact request body, unparsed.
            </SdkParam>
            <SdkParam name="signatureHeader" type="string | null" required>
              The <code className="font-mono">X-Offbank-Signature</code> header.
            </SdkParam>
            <SdkParam name="secret" type="string" required>
              Your webhook signing secret (Settings → Webhook signing secret).
            </SdkParam>
            <SdkParam name="toleranceSeconds" type="number">
              Reject events older than this many seconds. Recommended:{" "}
              <code className="font-mono">300</code>.
            </SdkParam>
          </div>
          <p className="text-[13px] text-[#8a8a8a] mb-3">
            See the full handler in “A complete example” above, or the Webhooks
            tab for the payload shape.
          </p>
        </SdkMethod>

        {/* Errors */}
        <div className="mt-14 border-t border-[#dedede] pt-8">
          <h3 className="text-xl font-bold mb-3">Error handling</h3>
          <p className="text-[#8a8a8a] text-sm mb-3 leading-relaxed">
            Any failed request throws an{" "}
            <code className="font-mono text-[13px] text-[#5c5c5c]">
              OffbankError
            </code>{" "}
            with a numeric <code className="font-mono">.status</code> and a
            machine-readable <code className="font-mono">.code</code>.
          </p>
          <CodeBlock language="typescript">
            {`import { Offbank, OffbankError } from "@offbank/sdk";

try {
  await offbank.payouts.create({ email: "x@y.com", amount: 250 });
} catch (err) {
  if (err instanceof OffbankError) {
    console.error(err.status, err.code, err.message); // e.g. 401 "Invalid API key"
  } else {
    throw err;
  }
}`}
          </CodeBlock>
          <p className="text-[13px] text-[#8a8a8a] mt-3">
            Fully typed - every method&apos;s params and return value are
            inferred, and you can import types like{" "}
            <code className="font-mono">Invoice</code> or{" "}
            <code className="font-mono">CreatePayoutParams</code> from the
            package.
          </p>
        </div>
      </section>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════
   INVOICES & PAYMENTS
   ═══════════════════════════════════════════════════════════ */

function InvoicesContent() {
  return (
    <div className="space-y-8">
      <section>
        <h2 className="text-2xl font-bold mb-4">Invoices &amp; Payments</h2>
        <p className="text-[#8a8a8a] mb-6">
          Create stablecoin invoices for any B2B transaction - cross-border
          orders, services, net-terms billing. Buyers pay from a hosted invoice
          page and funds settle to your vault in seconds.
        </p>

        {/* How it works */}
        <div className="bg-[#2b5cff]/10 border border-[#2b5cff]/30 rounded-lg p-4 mb-8">
          <h3 className="text-lg font-semibold text-[#2b5cff] mb-2">
            Settlement Flow
          </h3>
          <ol className="text-[#8a8a8a] text-sm space-y-2">
            <li>1. Create an invoice from the dashboard</li>
            <li>2. Buyer gets an email with a link to the invoice</li>
            <li>3. They click, connect a wallet, and pay in stablecoins</li>
            <li>4. Funds settle to your vault in seconds on Solana</li>
            <li>5. Both parties get a receipt with on-chain proof</li>
          </ol>
        </div>

        {/* Create Invoice */}
        <h3 className="text-xl font-semibold mb-4">Create an Invoice</h3>
        <p className="text-[#8a8a8a] mb-4">
          From your dashboard, go to{" "}
          <strong className="text-[#5c5c5c]">Invoices → Create Invoice</strong>.
          Enter the line items, memo, and buyer email. Offbank generates a
          unique invoice page and sends it to the buyer automatically.
        </p>
        <div className="bg-[#f2f2f2] border border-[#dedede] rounded-lg p-4 mb-6">
          <p className="text-sm text-[#8a8a8a]">
            <strong className="text-[#5c5c5c]">Invoice fields:</strong>
          </p>
          <ul className="text-sm text-[#8a8a8a] mt-2 space-y-1">
            <li>
              • <strong>Amount</strong>, Invoice total in USD (settled in stablecoins)
            </li>
            <li>
              • <strong>Memo</strong>, Description (e.g. &quot;PO #4821, 500
              units&quot;)
            </li>
            <li>
              • <strong>Buyer email</strong>, Invoice auto-sent to this
              address
            </li>
            <li>
              • <strong>Currency</strong>, USDC, USDT or USDG
            </li>
          </ul>
        </div>

        {/* Hosted invoice page */}
        <h3 className="text-xl font-semibold mb-4 mt-8">Hosted Invoice Page</h3>
        <p className="text-[#8a8a8a] mb-4">
          Every invoice has its own hosted pay page. Share it via email,
          text, or any channel, the buyer clicks, connects a wallet, and pays.
          No app download required.
        </p>
        <div className="bg-[#f2f2f2] border border-[#dedede] rounded-lg p-4 mb-6">
          <p className="text-sm text-[#8a8a8a]">
            <strong className="text-[#5c5c5c]">Invoice URL format:</strong>{" "}
            <code className="text-[#2b5cff]">
              https://offbankpay.com/invoice/&#123;token&#125;
            </code>
          </p>
          <p className="text-sm text-[#8a8a8a] mt-2">
            The buyer sees the line items, total, memo, and a one-click
            stablecoin payment button.
          </p>
        </div>

        {/* Payment Status */}
        <h3 className="text-xl font-semibold mb-4 mt-8">
          Track Payment Status
        </h3>
        <p className="text-[#8a8a8a] mb-4">
          Monitor all invoices from{" "}
          <strong className="text-[#5c5c5c]">Dashboard → Invoices</strong>. Each
          invoice shows its current status:
        </p>
        <div className="bg-[#f2f2f2] rounded-lg overflow-hidden mb-6">
          <table className="w-full text-left">
            <thead className="bg-white">
              <tr>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Meaning</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#dedede]">
              <tr>
                <td className="px-4 py-3 font-mono text-[#8a8a8a]">draft</td>
                <td className="px-4 py-3 text-[#8a8a8a]">
                  Created but not yet sent to the buyer
                </td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-mono text-[#d29500]">sent</td>
                <td className="px-4 py-3 text-[#8a8a8a]">
                  Emailed to the buyer, awaiting payment
                </td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-mono text-[#d29500]">viewed</td>
                <td className="px-4 py-3 text-[#8a8a8a]">
                  The buyer has opened the invoice
                </td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-mono text-[#2b5cff]">paid</td>
                <td className="px-4 py-3 text-[#8a8a8a]">
                  Payment received and confirmed on-chain
                </td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-mono text-[#d92d20]">overdue</td>
                <td className="px-4 py-3 text-[#8a8a8a]">
                  Past the due date and still unpaid
                </td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-mono text-[#8a8a8a]">
                  cancelled
                </td>
                <td className="px-4 py-3 text-[#8a8a8a]">
                  Cancelled before payment
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════
   DASHBOARD
   ═══════════════════════════════════════════════════════════ */

function DashboardContent() {
  return (
    <div className="space-y-8">
      <section>
        <h2 className="text-2xl font-bold mb-4">Operator Dashboard</h2>
        <p className="text-[#8a8a8a] mb-6">
          Monitor your settlement volume, pay suppliers, approve payments, and
          cash out from the dashboard.
        </p>

        {/* Overview */}
        <h3 className="text-xl font-semibold mb-4">Dashboard Features</h3>
        <div className="grid md:grid-cols-2 gap-4 mb-8">
          <div className="bg-[#f2f2f2] border border-[#dedede] rounded-lg p-4">
            <h4 className="font-medium text-[#171717] mb-2">
              Settlement Volume
            </h4>
            <p className="text-sm text-[#8a8a8a]">
              Real-time view of total stablecoin volume settled, active invoices, and payment
              history across all channels.
            </p>
          </div>
          <div className="bg-[#f2f2f2] border border-[#dedede] rounded-lg p-4">
            <h4 className="font-medium text-[#171717] mb-2">Invoices</h4>
            <p className="text-sm text-[#8a8a8a]">
              Create, track, and manage stablecoin invoices. View payment status,
              re-send links, and export records.
            </p>
          </div>
          <div className="bg-[#f2f2f2] border border-[#dedede] rounded-lg p-4">
            <h4 className="font-medium text-[#171717] mb-2">Treasury</h4>
            <p className="text-sm text-[#8a8a8a]">
              Your stablecoin balances in one place. Fund payouts and cash out
              to a local bank account.
            </p>
          </div>
          <div className="bg-[#f2f2f2] border border-[#dedede] rounded-lg p-4">
            <h4 className="font-medium text-[#171717] mb-2">Audit Trail</h4>
            <p className="text-sm text-[#8a8a8a]">
              On-chain signatures and approval history for every transaction.
              Export-ready records.
            </p>
          </div>
        </div>

        {/* Vault */}
        <h3 className="text-xl font-semibold mb-4">Vault &amp; Approvals</h3>
        <p className="text-[#8a8a8a] mb-4">
          Your funds sit in a multisig vault that only your team controls.
          Outgoing payments are proposed, approved by the required signers, and
          then executed on-chain.
        </p>
        <div className="bg-[#f2f2f2] rounded-lg p-6 border border-[#dedede] mb-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-center">
            <div>
              <p className="text-sm text-[#8a8a8a] mb-1">Custody</p>
              <p className="text-lg font-semibold text-[#171717]">
                Non-custodial
              </p>
              <p className="text-xs text-[#8a8a8a]">Your keys, your vault</p>
            </div>
            <div>
              <p className="text-sm text-[#8a8a8a] mb-1">Approvals</p>
              <p className="text-lg font-semibold text-[#171717]">Multisig</p>
              <p className="text-xs text-[#8a8a8a]">Threshold you set</p>
            </div>
            <div>
              <p className="text-sm text-[#8a8a8a] mb-1">Settlement</p>
              <p className="text-lg font-semibold text-[#171717]">Stablecoins</p>
              <p className="text-xs text-[#8a8a8a]">Direct to your vault</p>
            </div>
          </div>
        </div>

        {/* Dashboard link */}
        <div className="bg-[#2b5cff]/10 border border-[#2b5cff]/20 rounded-lg p-4 mt-8">
          <h4 className="font-medium text-[#2b5cff] mb-2">
            Access the Dashboard
          </h4>
          <p className="text-[#8a8a8a] text-sm">
            Visit{" "}
            <a href="/dashboard" className="text-[#2b5cff] hover:underline">
              /dashboard
            </a>{" "}
            to see the live dashboard with real-time on-chain data and
            treasury balances.
          </p>
        </div>
      </section>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════
   REST API
   ═══════════════════════════════════════════════════════════ */

function Endpoint({
  method,
  path,
  children,
}: {
  method: "GET" | "POST" | "DELETE";
  path: string;
  children: ReactNode;
}) {
  const color =
    method === "POST"
      ? "text-[#2b5cff] bg-[#2b5cff]/15"
      : method === "DELETE"
        ? "text-[#d92d20] bg-[#d92d20]/10"
        : "text-[#2970ff] bg-[#2970ff]/10";
  return (
    <div className="border border-[#dedede] rounded-lg overflow-hidden mb-6">
      <div className="bg-[#f2f2f2] px-4 py-3 flex items-center gap-3">
        <span className={`px-2 py-1 rounded text-sm font-mono ${color}`}>
          {method}
        </span>
        <code className="text-[#171717]">{path}</code>
      </div>
      <div className="p-4 space-y-3">{children}</div>
    </div>
  );
}

function APIContent() {
  return (
    <div className="space-y-8">
      <section>
        <h2 className="text-2xl font-bold mb-4">REST API reference</h2>
        <p className="text-[#8a8a8a] mb-6">
          Everything the SDK does, over plain HTTP. Use it from any language.
          The{" "}
          <code className="font-mono text-[13px] text-[#5c5c5c]">
            @offbank/sdk
          </code>{" "}
          package wraps these endpoints with types.
        </p>

        {/* Base URL */}
        <div className="bg-[#f2f2f2] rounded-lg p-4 mb-6">
          <p className="text-[#8a8a8a] text-sm mb-1">Base URL</p>
          <code className="text-[#2b5cff]">https://offbankpay.com/api</code>
        </div>

        {/* Authentication */}
        <div className="bg-[#f2f2f2] border border-[#dedede] rounded-lg p-4 mb-8">
          <h3 className="text-lg font-semibold text-[#171717] mb-2">
            Authentication
          </h3>
          <p className="text-[#8a8a8a] text-sm mb-3">
            Server-to-server calls authenticate with your{" "}
            <strong className="text-[#5c5c5c]">API key</strong> - send it as an{" "}
            <code className="font-mono text-[12px]">x-api-key</code> header (or{" "}
            <code className="font-mono text-[12px]">
              Authorization: Bearer
            </code>
            ). Create keys in{" "}
            <strong className="text-[#5c5c5c]">Settings → API keys</strong>.
            Never expose a key in a browser.
          </p>
          <CodeBlock language="bash">
            {`curl https://offbankpay.com/api/invoices \\
  -H "x-api-key: $OFFBANK_API_KEY"`}
          </CodeBlock>
        </div>

        {/* Invoices */}
        <h3 className="text-lg font-semibold text-[#5c5c5c] mt-10 mb-4">
          Invoices
        </h3>
        <Endpoint method="POST" path="/invoices">
          <p className="text-[#8a8a8a] text-sm">
            Create an invoice and (by default) email the buyer a hosted stablecoin pay
            link. Optional <code className="font-mono">currency</code>:{" "}
            <code className="font-mono">USDC</code> (default),{" "}
            <code className="font-mono">USDT</code> or{" "}
            <code className="font-mono">USDG</code>. Requires an API key.
          </p>
          <CodeBlock language="json">
            {`// request
{
  "buyerName": "Acme Imports GmbH",
  "buyerEmail": "ap@acme-imports.example",
  "lineItems": [
    { "description": "Order #4421", "quantity": 1, "unitPrice": 47500 }
  ],
  "dueDate": "2027-02-01",
  "currency": "USDC",
  "memo": "Net 30",
  "sendEmail": true
}`}
          </CodeBlock>
          <CodeBlock language="json">
            {`// response
{ "id": "inv_9hwbf9...", "invoiceNumber": "INV-202701-7792", "status": "sent", "total": 47500, "buyerEmail": "ap@acme-imports.example", "viewToken": "ykh2w8...", "invoiceUrl": "https://offbankpay.com/invoice/ykh2w8...", "createdAt": "2027-01-02T10:00:00Z" }`}
          </CodeBlock>
        </Endpoint>
        <Endpoint method="GET" path="/invoices?status=&limit=&offset=">
          <p className="text-[#8a8a8a] text-sm">
            List your invoices. Optional{" "}
            <code className="font-mono">status</code> filter (draft, sent,
            viewed, paid, overdue, cancelled). Add{" "}
            <code className="font-mono">?stats=true</code> for totals.
          </p>
        </Endpoint>
        <Endpoint method="GET" path="/invoices/{id}">
          <p className="text-[#8a8a8a] text-sm">Fetch a single invoice by id.</p>
        </Endpoint>

        {/* Payouts */}
        <h3 className="text-lg font-semibold text-[#5c5c5c] mt-10 mb-4">
          Payouts
        </h3>
        <Endpoint method="POST" path="/payouts">
          <p className="text-[#8a8a8a] text-sm">
            Send stablecoins to anyone by email - supplier payments, contractor
            and partner payouts, cross-border settlements. They claim with any
            wallet (or one we provision) and it settles in seconds. Funded from
            your treasury balance. Optional{" "}
            <code className="font-mono">currency</code>:{" "}
            <code className="font-mono">USDC</code> (default),{" "}
            <code className="font-mono">USDT</code> or{" "}
            <code className="font-mono">USDG</code>. Requires an API key.
          </p>
          <CodeBlock language="json">
            {`// request
{ "email": "finance@supplier.example", "amount": 12500.00, "currency": "USDT", "memo": "PO-2291" }`}
          </CodeBlock>
          <CodeBlock language="json">
            {`// response
{ "id": "po_9hwbf9...", "email": "finance@supplier.example", "amount": 12500, "currency": "USDT", "memo": "PO-2291", "status": "sent", "delivery": "claim_link", "claimUrl": "https://offbankpay.com/claim/...", "createdAt": "2027-01-02T10:00:00Z", "expiresAt": "2027-01-09T10:00:00Z" }`}
          </CodeBlock>
        </Endpoint>
        <Endpoint method="GET" path="/payouts?status=&limit=&offset=">
          <p className="text-[#8a8a8a] text-sm">
            List your payouts, newest first. Optional{" "}
            <code className="font-mono">status</code> filter.
          </p>
        </Endpoint>

        <p className="text-[13px] text-[#8a8a8a] mt-4">
          On success, Offbank verifies every payment on-chain and fires a signed{" "}
          <code className="font-mono">payment.completed</code> webhook - see the
          Webhooks tab.
        </p>
      </section>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════
   WEBHOOKS
   ═══════════════════════════════════════════════════════════ */

function WebhooksContent() {
  return (
    <div className="space-y-8">
      <section>
        <h2 className="text-2xl font-bold mb-4">Webhooks</h2>
        <p className="text-[#8a8a8a] mb-6">
          Get notified in real-time when invoices are paid and payouts are
          claimed.
        </p>

        {/* Setup */}
        <h3 className="text-xl font-semibold mb-4">Setting Up Webhooks</h3>
        <p className="text-[#8a8a8a] mb-4">
          Configure your webhook endpoint in the Offbank dashboard under{" "}
          <strong className="text-[#5c5c5c]">Dashboard → Webhooks</strong>.
          We&apos;ll send a POST request whenever a payment event occurs.
        </p>

        {/* Payload */}
        <h3 className="text-xl font-semibold mb-4 mt-8">Webhook Payload</h3>
        <CodeBlock language="json">
          {`{
  "event": "payment.completed",
  "data": {
    "paymentId": "pay_abc123",
    "amount": 12500.00,
    "currency": "USDC",
    "customerWallet": "DjLFeMQ3...rSQV",
    "paymentSignature": "5xKj...abc",
    "completedAt": 1752158400000,
    "receiptUrl": "https://offbankpay.com/receipts/pay_abc123"
  },
  "timestamp": 1752158401000
}`}
        </CodeBlock>

        {/* Handler Example */}
        <h3 className="text-xl font-semibold mb-4 mt-8">
          Example Handler (Next.js)
        </h3>
        <CodeBlock language="typescript">
          {`// app/api/webhooks/offbank/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { Offbank } from '@offbank/sdk';

const offbank = new Offbank({ apiKey: process.env.OFFBANK_API_KEY! });

export async function POST(req: NextRequest) {
  const body = await req.text(); // raw body - required to verify the signature

  const ok = offbank.webhooks.verify(
    body,
    req.headers.get('X-Offbank-Signature'),
    process.env.OFFBANK_WEBHOOK_SECRET!, // Dashboard → Settings → Webhook signing secret
    300,                                 // reject events older than 5 minutes
  );
  if (!ok) {
    return NextResponse.json({ error: 'Invalid signature' }, { status: 401 });
  }

  const event = JSON.parse(body);
  if (event.event === 'payment.completed') {
    // Offbank already verified this payment on-chain - safe to reconcile.
    await markPaid(event.data.paymentId, event.data.paymentSignature);
  }

  return NextResponse.json({ received: true });
}`}
        </CodeBlock>

        {/* Events */}
        <h3 className="text-xl font-semibold mb-4 mt-8">Event Types</h3>
        <div className="bg-[#f2f2f2] rounded-lg overflow-hidden">
          <table className="w-full text-left">
            <thead className="bg-white">
              <tr>
                <th className="px-4 py-3 font-medium">Event</th>
                <th className="px-4 py-3 font-medium">Description</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#dedede]">
              <tr>
                <td className="px-4 py-3 font-mono text-[#2b5cff]">
                  payment.completed
                </td>
                <td className="px-4 py-3 text-[#8a8a8a]">
                  Invoice paid and confirmed on-chain
                </td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-mono text-[#8a8a8a]">
                  payment.expired
                </td>
                <td className="px-4 py-3 text-[#8a8a8a]">
                  Invoice expired before payment{" "}
                  <span className="text-[#d29500]">(planned)</span>
                </td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-mono text-[#8a8a8a]">
                  payment.failed
                </td>
                <td className="px-4 py-3 text-[#8a8a8a]">
                  Payment failed due to an error{" "}
                  <span className="text-[#d29500]">(planned)</span>
                </td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-mono text-[#2b5cff]">
                  payout.created
                </td>
                <td className="px-4 py-3 text-[#8a8a8a]">
                  Payout created and the claim link sent to the recipient
                </td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-mono text-[#2b5cff]">
                  payout.claimed
                </td>
                <td className="px-4 py-3 text-[#8a8a8a]">
                  Recipient claimed the payout and funds were delivered
                </td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-mono text-[#8a8a8a]">
                  payout.expired
                </td>
                <td className="px-4 py-3 text-[#8a8a8a]">
                  Claim link expired before the payout was claimed
                </td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-mono text-[#8a8a8a]">
                  payout.failed
                </td>
                <td className="px-4 py-3 text-[#8a8a8a]">
                  Payout could not be delivered
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Security */}
        <div className="bg-[#d29500]/10 border border-[#d29500]/20 rounded-lg p-4 mt-8">
          <h4 className="font-medium text-[#d29500] mb-2">Security Note</h4>
          <p className="text-[#8a8a8a]">
            Always verify the webhook signature before processing events. Never
            trust the payload without verification. Offbank webhooks use
            HMAC-SHA256.
          </p>
        </div>
      </section>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════
   TROUBLESHOOTING
   ═══════════════════════════════════════════════════════════ */

function TroubleshootingContent() {
  return (
    <div className="space-y-8">
      <section>
        <h2 className="text-2xl font-bold mb-4">Troubleshooting</h2>
        <p className="text-[#8a8a8a] mb-6">
          Common issues and how to fix them.
        </p>

        <div className="space-y-4">
          <TroubleshootingItem
            question="Payment stuck on 'Processing'"
            answer={`This usually means the transaction is waiting for confirmation. Solana transactions typically confirm in 1-2 seconds. If stuck longer:\n• Check your internet connection\n• The RPC endpoint may be congested, try refreshing\n• If using devnet, the network may be slower, wait 30 seconds`}
          />

          <TroubleshootingItem
            question="'Insufficient balance' error"
            answer={`The buyer's wallet doesn't have enough stablecoins to complete the payment. They can:\n• Transfer more from another wallet\n• Buy more using the built-in fiat on-ramp`}
          />

          <TroubleshootingItem
            question="Webhook signature verification failing"
            answer={`Offbank webhooks use HMAC-SHA256:\n• Make sure the webhook secret in your config matches the value Offbank is signing with\n• The signature is computed over the raw request body, don't parse before verifying\n• Check for encoding issues, the body must be the exact bytes received`}
          />

          <TroubleshootingItem
            question="How do I test without real money?"
            answer={`Use Solana devnet for testing:\n• Get devnet SOL from faucet.solana.com\n• Get devnet stablecoins from the test faucet in our demo\n• All payment flows work identically on devnet\n• Visit /demo to try the invoice flow`}
          />

          <TroubleshootingItem
            question="How do I get support?"
            answer={`We're here to help:\n• GitHub Issues: github.com/ABFX15/x402-hack-payment\n• Email: support@settlr.dev`}
          />
        </div>
      </section>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════
   SHARED COMPONENTS
   ═══════════════════════════════════════════════════════════ */

function TroubleshootingItem({
  question,
  answer,
}: {
  question: string;
  answer: string;
}) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <div className="border border-[#dedede] rounded-lg overflow-hidden">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="w-full px-4 py-4 flex items-center justify-between text-left hover:bg-[#f2f2f2] transition-colors"
      >
        <span className="font-medium">{question}</span>
        <span
          className={`text-[#2b5cff] transition-transform ${
            isOpen ? "rotate-180" : ""
          }`}
        >
          ▼
        </span>
      </button>
      {isOpen && (
        <div className="px-4 pb-4">
          <p className="text-[#8a8a8a] whitespace-pre-line">{answer}</p>
        </div>
      )}
    </div>
  );
}

function CodeBlock({
  children,
  language,
}: {
  children: string;
  language: string;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(children);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const highlightCode = (code: string, lang: string) => {
    if (lang === "bash") {
      return code.split("\n").map((line, i) => (
        <div key={i}>
          {line.startsWith("#") ? (
            <span className="text-[#8a8a8a]">{line}</span>
          ) : (
            <>
              <span className="text-[#8a8a8a]">$ </span>
              <span className="text-[#2b5cff]">{line}</span>
            </>
          )}
        </div>
      ));
    }

    if (lang === "json") {
      return code.split("\n").map((line, i) => {
        const highlighted = line
          .replace(/"([^"]+)":/g, '<span class="text-[#2b5cff]">"$1"</span>:')
          .replace(/: "([^"]+)"/g, ': <span class="text-[#2b5cff]">"$1"</span>')
          .replace(/: (\d+)/g, ': <span class="text-[#d29500]">$1</span>')
          .replace(
            /: (true|false|null)/g,
            ': <span class="text-[#2b5cff]">$1</span>',
          );
        return (
          <div key={i} dangerouslySetInnerHTML={{ __html: highlighted }} />
        );
      });
    }

    const keywords = [
      "import",
      "export",
      "from",
      "const",
      "let",
      "var",
      "function",
      "async",
      "await",
      "return",
      "if",
      "else",
      "try",
      "catch",
      "throw",
      "new",
      "class",
      "interface",
      "type",
      "extends",
      "implements",
      "default",
      "typeof",
    ];
    const builtins = [
      "console",
      "process",
      "window",
      "document",
      "Promise",
      "Error",
      "JSON",
      "Object",
      "Array",
      "String",
      "Number",
      "Boolean",
      "Date",
      "Math",
      "crypto",
    ];
    const reactKeywords = [
      "useState",
      "useEffect",
      "useCallback",
      "useMemo",
      "useRef",
      "useContext",
    ];

    return code.split("\n").map((line, lineIndex) => {
      if (line.trim().startsWith("//")) {
        return (
          <div key={lineIndex} className="text-[#8a8a8a]">
            {line}
          </div>
        );
      }

      const lineChars = line;
      const tokens: { type: string; value: string }[] = [];
      let i = 0;
      while (i < lineChars.length) {
        if (
          lineChars[i] === '"' ||
          lineChars[i] === "'" ||
          lineChars[i] === "`"
        ) {
          const quote = lineChars[i];
          let str = quote;
          i++;
          while (i < lineChars.length && lineChars[i] !== quote) {
            if (lineChars[i] === "\\" && i + 1 < lineChars.length) {
              str += lineChars[i] + lineChars[i + 1];
              i += 2;
            } else {
              str += lineChars[i];
              i++;
            }
          }
          if (i < lineChars.length) str += lineChars[i++];
          tokens.push({ type: "string", value: str });
          continue;
        }

        if (lineChars[i] === "/" && lineChars[i + 1] === "/") {
          tokens.push({ type: "comment", value: lineChars.slice(i) });
          break;
        }

        if (/[a-zA-Z_$]/.test(lineChars[i])) {
          let word = "";
          while (i < lineChars.length && /[a-zA-Z0-9_$]/.test(lineChars[i])) {
            word += lineChars[i++];
          }
          if (keywords.includes(word)) {
            tokens.push({ type: "keyword", value: word });
          } else if (builtins.includes(word)) {
            tokens.push({ type: "builtin", value: word });
          } else if (reactKeywords.includes(word)) {
            tokens.push({ type: "react", value: word });
          } else if (word[0] === word[0].toUpperCase() && /[a-z]/.test(word)) {
            tokens.push({ type: "class", value: word });
          } else {
            tokens.push({ type: "identifier", value: word });
          }
          continue;
        }

        if (/[0-9]/.test(lineChars[i])) {
          let num = "";
          while (i < lineChars.length && /[0-9._]/.test(lineChars[i])) {
            num += lineChars[i++];
          }
          tokens.push({ type: "number", value: num });
          continue;
        }

        if (lineChars[i] === "<" && /[A-Za-z\/]/.test(lineChars[i + 1] || "")) {
          let tag = "<";
          i++;
          while (
            i < lineChars.length &&
            lineChars[i] !== ">" &&
            lineChars[i] !== " "
          ) {
            tag += lineChars[i++];
          }
          tokens.push({ type: "tag", value: tag });
          continue;
        }

        tokens.push({ type: "punctuation", value: lineChars[i++] });
      }

      return (
        <div key={lineIndex}>
          {tokens.map((token, tokenIndex) => {
            switch (token.type) {
              case "keyword":
                return (
                  <span key={tokenIndex} className="text-pink-400">
                    {token.value}
                  </span>
                );
              case "string":
                return (
                  <span key={tokenIndex} className="text-[#2b5cff]">
                    {token.value}
                  </span>
                );
              case "comment":
                return (
                  <span key={tokenIndex} className="text-[#8a8a8a]">
                    {token.value}
                  </span>
                );
              case "number":
                return (
                  <span key={tokenIndex} className="text-[#d29500]">
                    {token.value}
                  </span>
                );
              case "builtin":
                return (
                  <span key={tokenIndex} className="text-[#2b5cff]">
                    {token.value}
                  </span>
                );
              case "react":
                return (
                  <span key={tokenIndex} className="text-[#2b5cff]">
                    {token.value}
                  </span>
                );
              case "class":
                return (
                  <span key={tokenIndex} className="text-[#ffc107]">
                    {token.value}
                  </span>
                );
              case "tag":
                return (
                  <span key={tokenIndex} className="text-[#2b5cff]">
                    {token.value}
                  </span>
                );
              default:
                return (
                  <span key={tokenIndex} className="text-[#5c5c5c]">
                    {token.value}
                  </span>
                );
            }
          })}
        </div>
      );
    });
  };

  return (
    <div className="relative bg-[#f2f2f2] rounded-lg overflow-hidden mb-4 border border-[#dedede]">
      <div className="flex items-center justify-between px-4 py-2 bg-white/70 border-b border-[#dedede]">
        <span className="text-xs text-[#8a8a8a] uppercase font-medium">
          {language}
        </span>
        <button
          onClick={handleCopy}
          className="text-xs text-[#8a8a8a] hover:text-[#171717] transition-colors px-2 py-1 rounded hover:bg-[#E8E4Da]"
        >
          {copied ? "✓ Copied" : "Copy"}
        </button>
      </div>
      <pre className="p-4 overflow-x-auto text-sm font-mono leading-relaxed">
        <code>{highlightCode(children, language)}</code>
      </pre>
    </div>
  );
}

function FeatureCard({
  icon,
  title,
  description,
}: {
  icon: string;
  title: string;
  description: string;
}) {
  return (
    <div className="bg-[#f2f2f2] border border-[#dedede] rounded-lg p-6">
      <div className="text-3xl mb-3">{icon}</div>
      <h3 className="font-semibold mb-2">{title}</h3>
      <p className="text-[#8a8a8a] text-sm">{description}</p>
    </div>
  );
}
