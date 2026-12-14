# @offbank/sdk

Server-side SDK for [Offbank](https://offbankpay.com) — non-custodial stablecoin (USDC, USDT, USDG) cross-border B2B payments. Create invoices, send payouts, and verify webhooks.

> **Server-side only.** Your API key can move money — never ship it to a browser.

## Install

```bash
npm install @offbank/sdk
```

Requires Node 18+ (uses the built-in `fetch`).

## Quick start

```ts
import { Offbank } from "@offbank/sdk";

const offbank = new Offbank({ apiKey: process.env.OFFBANK_API_KEY! });
```

Get an API key from your dashboard → **Settings → API keys**.

## Invoices

```ts
const invoice = await offbank.invoices.create({
  buyerName: "Acme Imports GmbH",
  buyerEmail: "ap@acme-imports.example",
  lineItems: [
    { description: "Order #4421", quantity: 10, unitPrice: 1200 },
  ],
  dueDate: "2027-02-01",
  memo: "Net 30",
});

console.log(invoice.invoiceUrl); // hosted stablecoin pay page

await offbank.invoices.list({ status: "sent", limit: 20 });
await offbank.invoices.get(invoice.id);
```

## Payouts

Pay anyone in stablecoins by email — they claim via a link (great for
supplier payments and cross-border partner payouts). `currency` is optional:
`"USDC"` (default), `"USDT"` or `"USDG"`:

```ts
await offbank.payouts.create({
  email: "finance@supplier.example",
  amount: 12500.0,
  currency: "USDT",
  memo: "PO-2291",
});
```

## Verifying webhooks

Offbank signs each webhook with your per-merchant secret. Verify the **raw**
request body before trusting it:

```ts
import { Offbank } from "@offbank/sdk";

// Express example — make sure you have the raw body (e.g. express.raw()).
app.post("/api/offbank-webhook", (req, res) => {
  const ok = offbank.webhooks.verify(
    req.body.toString("utf8"),                // raw body string
    req.header("X-Offbank-Signature"),        // signature header
    process.env.OFFBANK_WEBHOOK_SECRET!,      // from the dashboard
    300,                                      // optional: max age in seconds
  );
  if (!ok) return res.status(400).send("bad signature");

  const event = JSON.parse(req.body.toString("utf8"));
  if (event.event === "payment.completed") {
    // mark the invoice paid — payment is verified on-chain by Offbank
  }
  res.sendStatus(200);
});
```

`verify()` returns `true` only when the HMAC-SHA256 signature matches (constant-time)
and, if you pass `toleranceSeconds`, the timestamp is fresh.

## Errors

Failed requests throw `OffbankError` with `.status` and `.code`:

```ts
import { OffbankError } from "@offbank/sdk";

try {
  await offbank.invoices.create(/* … */);
} catch (e) {
  if (e instanceof OffbankError) console.error(e.status, e.code, e.message);
}
```

## License

MIT
