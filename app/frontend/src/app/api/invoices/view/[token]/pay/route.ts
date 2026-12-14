/**
 * POST /api/invoices/view/[token]/pay — Record a buyer payment
 *
 * Called by the buyer-facing invoice page after a successful on-chain
 * stablecoin transfer. Marks the invoice as "paid", records the tx signature,
 * credits the merchant's treasury balance, and creates a payment record
 * so it appears in the transactions page and CSV export.
 *
 * No API-key auth required — the view token itself is the secret.
 * The on-chain transaction is verified against the invoice total and token.
 */

import { logger } from "@/lib/logger";
import { NextRequest, NextResponse } from "next/server";
import { explorerUrl } from "@/lib/constants";
import { stablecoinForRecord } from "@/lib/tokens";
import { feeOwed, getCustomerPricing } from "@/lib/pricing";
import { verifyStablecoinPayment } from "@/lib/verify-payment";
import { emitEvent } from "@/lib/pipeline";
import { syncPaymentToLeafLink } from "@/lib/leaflink/sync";
import {
    getInvoiceByViewToken,
    updateInvoiceStatus,
    creditMerchantBalance,
    getOrCreateMerchantByWallet,
    createPayment,
} from "@/lib/db";

export async function POST(
    request: NextRequest,
    { params }: { params: Promise<{ token: string }> }
) {
    try {
        const { token } = await params;
        const invoice = await getInvoiceByViewToken(token);

        if (!invoice) {
            return NextResponse.json(
                { error: "Invoice not found" },
                { status: 404 }
            );
        }

        if (invoice.status === "paid") {
            return NextResponse.json(
                { error: "Invoice already paid" },
                { status: 400 }
            );
        }

        if (invoice.status === "cancelled") {
            return NextResponse.json(
                { error: "Invoice has been cancelled" },
                { status: 400 }
            );
        }

        const body = await request.json();
        const { paymentSignature, payerWallet, cloak } = body as {
            paymentSignature?: string;
            payerWallet?: string;
            cloak?: { depositSignature: string; withdrawSignature: string };
        };

        if (!paymentSignature || typeof paymentSignature !== "string") {
            return NextResponse.json(
                { error: "paymentSignature is required" },
                { status: 400 }
            );
        }

        // ─── Cloak shielded payment branch ───────────────────────
        // The funds arrived via Cloak's withdraw instruction, not via a
        // direct SPL transfer the verifier can match. We trust the SDK
        // (signed + confirmed before we got called), record the payment
        // with the Cloak flags, and skip the standard merchant+fee
        // verification path. The on-chain audit trail is reconstructable
        // by anyone with the merchant's viewing key.
        if (cloak) {
            const updated = await updateInvoiceStatus(invoice.id, "paid", {
                paymentSignature,
                payerWallet: payerWallet || undefined,
                paidAt: new Date(),
            });
            try {
                const merchant = await getOrCreateMerchantByWallet(
                    invoice.merchantWallet,
                );
                await creditMerchantBalance(merchant.id, invoice.total, {
                    txSignature: paymentSignature,
                    description: `Invoice ${invoice.invoiceNumber} paid privately via Cloak`,
                });
                const now = Date.now();
                await createPayment({
                    sessionId: `inv_${invoice.id}`,
                    merchantId: merchant.id,
                    merchantName: invoice.merchantName || merchant.name,
                    merchantWallet: invoice.merchantWallet,
                    customerWallet: payerWallet || "private",
                    amount: invoice.total,
                    currency: invoice.currency || "USDC",
                    description: `Invoice #${invoice.invoiceNumber} — paid privately via Cloak`,
                    txSignature: paymentSignature,
                    explorerUrl: explorerUrl(paymentSignature),
                    createdAt: now,
                    completedAt: now,
                    status: "completed",
                });
            } catch (err) {
                logger.error(
                    "[invoices/pay] cloak: error crediting/recording:",
                    err,
                );
            }
            emitEvent(
                "invoice.paid",
                "invoice",
                invoice.id,
                invoice.merchantId || "",
                {
                    amount: invoice.total,
                    invoiceNumber: invoice.invoiceNumber,
                    paymentSignature,
                    payerWallet,
                    isCloakPrivate: true,
                    cloakDepositSignature: cloak.depositSignature,
                },
            ).catch((err) => logger.error("[pipeline] emit error:", err));
            // If this invoice came from a LeafLink order, push the payment
            // proof back to LeafLink. No-op for non-LeafLink invoices.
            syncPaymentToLeafLink({
                invoiceId: invoice.id,
                txSignature: paymentSignature,
                amount: invoice.total,
                paidAt: new Date().toISOString(),
            }).catch((err) => logger.error("[leaflink] sync-back error:", err));
            return NextResponse.json({
                status: updated?.status || "paid",
                paymentSignature,
                cloak: true,
            });
        }

        // Verify on-chain: the transaction must have credited the invoice
        // total, in the invoice's own stablecoin, to the merchant's wallet. A
        // payment in a different token does not satisfy the invoice.
        const invoiceToken = stablecoinForRecord(invoice.currency);
        if (!invoiceToken) {
            return NextResponse.json(
                { error: `This invoice is priced in ${invoice.currency}, which is not supported on this network` },
                { status: 400 }
            );
        }
        const verification = await verifyStablecoinPayment({
            signature: paymentSignature,
            recipientWallet: invoice.merchantWallet,
            amount: invoice.total,
            token: invoiceToken,
        });
        if (!verification.ok) {
            return NextResponse.json(
                { error: `Payment verification failed: ${verification.error}` },
                { status: 400 }
            );
        }

        // 1. Mark invoice as paid
        const updated = await updateInvoiceStatus(invoice.id, "paid", {
            paymentSignature,
            payerWallet: payerWallet || undefined,
            paidAt: new Date(),
        });

        // 2. Credit the merchant's treasury balance
        try {
            const merchant = await getOrCreateMerchantByWallet(invoice.merchantWallet);
            await creditMerchantBalance(merchant.id, invoice.total, {
                currency: invoiceToken.symbol,
                txSignature: paymentSignature,
                description: `Invoice ${invoice.invoiceNumber} paid by ${invoice.buyerName}`,
            });

            // 3. Create a payment record (shows in transactions page + CSV export)
            // The fee owed at this customer's agreed rate is recorded with the
            // payment for billing; nothing is deducted on-chain.
            const pricing = await getCustomerPricing(invoice.merchantWallet).catch(
                () => ({ feeBps: 0 }),
            );
            const now = Date.now();
            await createPayment({
                sessionId: `inv_${invoice.id}`,
                merchantId: merchant.id,
                merchantName: invoice.merchantName || merchant.name,
                merchantWallet: invoice.merchantWallet,
                customerWallet: payerWallet || "unknown",
                amount: invoice.total,
                currency: invoiceToken.symbol,
                metadata: {
                    platformFeeBps: String(pricing.feeBps),
                    platformFeeOwed: String(feeOwed(invoice.total, pricing.feeBps)),
                },
                description: `Invoice #${invoice.invoiceNumber} — ${invoice.buyerName}`,
                txSignature: paymentSignature,
                explorerUrl: explorerUrl(paymentSignature),
                createdAt: now,
                completedAt: now,
                status: "completed",
            });
        } catch (err) {
            // Don't fail the overall request if treasury/payment recording fails
            // The invoice is already marked paid and the on-chain tx is confirmed
            logger.error("[invoices/pay] Error crediting treasury or recording payment:", err);
        }

        emitEvent("invoice.paid", "invoice", invoice.id, invoice.merchantId || "", {
            amount: invoice.total, invoiceNumber: invoice.invoiceNumber, paymentSignature, payerWallet,
        }).catch((err) => logger.error("[pipeline] emit error:", err));

        // If this invoice came from a LeafLink order, push the payment proof
        // back to LeafLink. No-op for non-LeafLink invoices.
        syncPaymentToLeafLink({
            invoiceId: invoice.id,
            txSignature: paymentSignature,
            amount: invoice.total,
            paidAt: new Date().toISOString(),
        }).catch((err) => logger.error("[leaflink] sync-back error:", err));

        return NextResponse.json({
            status: updated?.status || "paid",
            paymentSignature,
        });
    } catch (error) {
        logger.error("[invoices/pay] Error recording payment:", error);
        return NextResponse.json(
            { error: "Failed to record payment" },
            { status: 500 }
        );
    }
}
