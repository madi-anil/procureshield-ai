import { useEffect, useState, type FormEvent } from "react";
import axios from "axios";
import {
  ShoppingCart,
  Trash2,
  Plus,
  Minus,
  AlertTriangle,
  AlertCircle,
  CheckCircle2,
  Loader2,
  ShieldAlert,
  ArrowRight,
  X,
} from "lucide-react";
import { apiClient } from "../api/apiClient";
import { AppLayout } from "../components/AppLayout";
import type {
  BackendCartSummary,
  CartLineItem,
  CartSummary,
  CheckoutOrderResponse,
} from "../types/cart";
import type { CatalogGovernanceFields } from "../types/catalog";

interface ApiErrorPayload {
  message?: string;
}

interface ToastMessage {
  type: "success" | "error";
  text: string;
}

type ExtendedCartLineItem = CartLineItem &
  CatalogGovernanceFields & {
    seats?: number;
    lineTotal?: number;
    product?: (CatalogGovernanceFields & { productName?: string }) | null;
  };

function getItemRowKey(item: CartLineItem, index: number): string | number {
  return item.id ?? item.itemId ?? `${item.productId}-${index}`;
}

function getItemSeats(item: CartLineItem & { seats?: number }): number {
  const value = Number(item.seats ?? item.seatQuantity ?? 1);
  return Number.isFinite(value) && value > 0 ? value : 1;
}

function getItemUnitPrice(item: CartLineItem): number {
  return item.unitPrice ?? item.pricePerSeat ?? 0;
}

function getItemSubtotal(
  item: CartLineItem & { seats?: number; lineTotal?: number }
): number {
  const explicit = item.lineTotal ?? item.subtotal;
  if (typeof explicit === "number" && Number.isFinite(explicit)) return explicit;
  return getItemUnitPrice(item) * getItemSeats(item);
}

function getRiskBadgeClass(score: number | null, riskLevel?: string | null): string {
  const normalized = riskLevel?.toUpperCase();
  if (normalized === "LOW" || (score !== null && score >= 80)) {
    return "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/70";
  }
  if (normalized === "MEDIUM" || (score !== null && score >= 60)) {
    return "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/70";
  }
  if (normalized === "HIGH" || (score !== null && score < 60)) {
    return "bg-red-50 text-red-700 border-red-200 dark:bg-red-950/50 dark:text-red-300 dark:border-red-800/70";
  }
  return "bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700";
}

function normalizeCart(raw?: BackendCartSummary | CartSummary | null): CartSummary {
  const items = Array.isArray(raw?.items) ? raw.items : [];
  const rawCost = raw?.estimatedTotalCost ?? raw?.totalEstimatedCost ?? 0;
  const parsedCost = Number(rawCost);
  const totalEstimatedCost = Number.isFinite(parsedCost) ? parsedCost : 0;
  const fallbackCount =
    "itemCount" in (raw ?? {}) && typeof (raw as CartSummary).itemCount === "number"
      ? (raw as CartSummary).itemCount!
      : items.length;
  const totalItems = typeof raw?.totalItems === "number" ? raw.totalItems : fallbackCount;

  return {
    ...(raw as CartSummary),
    items,
    totalItems,
    itemCount: totalItems,
    estimatedTotalCost: totalEstimatedCost,
    totalEstimatedCost,
    exceedsRemainingBudget: Boolean(raw?.exceedsRemainingBudget),
  };
}

function extractApiMessage(err: unknown, fallback: string): string {
  if (axios.isAxiosError<ApiErrorPayload>(err)) {
    return err.response?.data?.message || fallback;
  }
  return fallback;
}

function getDefaultFutureDate(): string {
  const nextYear = new Date();
  nextYear.setFullYear(nextYear.getFullYear() + 1);
  return nextYear.toISOString().slice(0, 10);
}

export function CartPage() {
  const [cart, setCart] = useState<CartSummary>({
    items: [],
    totalEstimatedCost: 0,
    checkoutBlocked: false,
    highRiskWarning: false,
  });
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [busyRowKey, setBusyRowKey] = useState<string | number | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const [justification, setJustification] = useState<string>("");
  const [contractEndDate, setContractEndDate] = useState<string>(getDefaultFutureDate);
  const [submittingCheckout, setSubmittingCheckout] = useState<boolean>(false);
  const [createdOrder, setCreatedOrder] = useState<CheckoutOrderResponse | null>(null);

  async function loadCart() {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.get<BackendCartSummary | CartSummary>("/cart");
      setCart(normalizeCart(res.data));
    } catch (err) {
      setError(extractApiMessage(err, "Could not load your requisition cart."));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadCart();
  }, []);

  async function handleUpdateSeats(
    item: CartLineItem,
    rowKey: string | number,
    nextSeats: number
  ) {
    if (nextSeats < 1) return;
    setBusyRowKey(rowKey);
    setToast(null);
    setCreatedOrder(null);
    try {
      const res = await apiClient.post<BackendCartSummary>("/cart/items", {
        productId: item.productId,
        seats: nextSeats,
      });
      if (res.data && Array.isArray(res.data.items)) {
        setCart(normalizeCart(res.data));
      } else {
        await loadCart();
      }
      setToast({
        type: "success",
        text: `Updated ${item.productName} to ${nextSeats} seat${nextSeats === 1 ? "" : "s"}.`,
      });
    } catch (err) {
      setToast({
        type: "error",
        text: extractApiMessage(err, "Could not update seat quantity."),
      });
    } finally {
      setBusyRowKey(null);
    }
  }

  async function handleRemoveItem(item: CartLineItem, rowKey: string | number) {
    const targetId = item.id ?? item.itemId;
    if (!targetId) return;
    setBusyRowKey(rowKey);
    setToast(null);
    setCreatedOrder(null);
    try {
      const res = await apiClient.delete<CartSummary | undefined>(`/cart/items/${targetId}`);
      if (res.data && Array.isArray(res.data.items)) {
        setCart(normalizeCart(res.data));
      } else {
        await loadCart();
      }
      setToast({
        type: "success",
        text: `Removed ${item.productName} from your cart.`,
      });
    } catch (err) {
      setToast({
        type: "error",
        text: extractApiMessage(err, "Could not remove line item."),
      });
    } finally {
      setBusyRowKey(null);
    }
  }

  async function handleCheckout(e: FormEvent) {
    e.preventDefault();
    if (cart.items.length === 0 || cart.checkoutBlocked) return;

    const trimmedJustification = justification.trim();
    if (!trimmedJustification) {
      setToast({
        type: "error",
        text: "Please enter a business justification before submitting the requisition.",
      });
      return;
    }

    setSubmittingCheckout(true);
    setToast(null);
    try {
      const res = await apiClient.post<CheckoutOrderResponse>("/orders/checkout", {
        justification: trimmedJustification,
        contractEndDate,
      });
      setCreatedOrder(res.data);
      setJustification("");
      await loadCart();
      setToast({
        type: "success",
        text: `Created Purchase Order ${res.data.poNumber} (${res.data.status}).`,
      });
    } catch (err) {
      setToast({
        type: "error",
        text: extractApiMessage(err, "Checkout failed. Please review cart items and dates."),
      });
    } finally {
      setSubmittingCheckout(false);
    }
  }

  const governanceAlerts = (cart.items as ExtendedCartLineItem[]).flatMap((item) => {
    const alerts: string[] = [];
    const tier = (item.planTier ?? item.product?.planTier ?? "ENTERPRISE").toUpperCase();
    const endDate = item.contractEndDate ?? item.product?.contractEndDate;
    const cap = item.monthlySpendCap ?? item.product?.monthlySpendCap;
    const name = item.productName ?? item.product?.productName ?? "Item";
    const subtotal = getItemSubtotal(item);

    if (tier === "CONSUMER" || tier === "TRIAL") {
      alerts.push(`${name} uses a ${tier} tier rather than an enterprise agreement.`);
    }

    if (endDate) {
      const parsed = new Date(endDate);
      if (!Number.isNaN(parsed.getTime())) {
        const daysLeft = Math.ceil((parsed.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
        if (daysLeft < 0) {
          alerts.push(`${name} contract/trial expired on ${endDate}.`);
        } else if (daysLeft <= 30) {
          alerts.push(`${name} contract/trial expires in ${daysLeft} day(s) (${endDate}).`);
        }
      }
    }

    if (typeof cap === "number" && cap > 0 && subtotal > cap) {
      alerts.push(`${name} subtotal (${subtotal}) exceeds monthly spend cap (${cap}).`);
    }

    return alerts;
  });

  const hasHighRiskItem =
    Boolean(cart.highRiskWarning) ||
    cart.items.some((item) => item.aiRiskScore !== null && item.aiRiskScore < 60);

  const highRiskCount = cart.items.filter(
    (item) => item.aiRiskScore !== null && item.aiRiskScore < 60
  ).length;

  const isCheckoutDisabled =
    loading ||
    submittingCheckout ||
    cart.items.length === 0 ||
    Boolean(cart.checkoutBlocked) ||
    busyRowKey !== null;

  return (
    <AppLayout>
      <div className="space-y-6" style={{ color: "var(--ps-text)" }}>
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Requisition Cart</h1>
          <p className="text-sm mt-0.5" style={{ color: "var(--ps-text-muted)" }}>
            Adjust seat counts, review AI contract risk warnings, and convert your requisition into a Purchase Order.
          </p>
        </div>

        {toast && (
          <div
            role="status"
            className={`rounded-xl border p-4 flex items-center justify-between gap-3 text-sm ${
              toast.type === "success"
                ? "bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/50 dark:border-emerald-800/70 dark:text-emerald-200"
                : "bg-red-50 border-red-200 text-red-800 dark:bg-red-950/50 dark:border-red-800/70 dark:text-red-200"
            }`}
          >
            <div className="flex items-center gap-2.5">
              {toast.type === "success" ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
              )}
              <span className="font-medium">{toast.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Dismiss notification"
              className="rounded p-1 opacity-75 hover:opacity-100 transition-colors cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {createdOrder && (
          <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/50 p-4 text-sm text-emerald-900 dark:text-emerald-100 space-y-1">
            <p className="font-semibold">
              Purchase Order {createdOrder.poNumber} submitted ({createdOrder.status})
            </p>
            <p className="font-mono text-xs tabular-nums text-emerald-800 dark:text-emerald-200">
              Total Amount: ${Number(createdOrder.totalAmount ?? 0).toLocaleString()}
              {createdOrder.requiresEscalation ? " · Escalation required for approval" : ""}
            </p>
          </div>
        )}

        {governanceAlerts.length > 0 && (
          <div className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/90 dark:bg-amber-950/40 p-4 text-sm text-amber-900 dark:text-amber-100 space-y-1">
            <div className="font-semibold text-xs uppercase tracking-wider text-amber-800 dark:text-amber-300">
              Cost &amp; Contract Governance Alerts
            </div>
            <ul className="list-disc pl-5 space-y-0.5 text-xs">
              {governanceAlerts.map((msg, idx) => (
                <li key={idx}>{msg}</li>
              ))}
            </ul>
          </div>
        )}

        {hasHighRiskItem && (
          <div className="rounded-xl border border-red-200 dark:border-red-800/70 bg-red-50/90 dark:bg-red-950/45 p-4 flex items-start gap-3 text-red-800 dark:text-red-200">
            <ShieldAlert className="h-5 w-5 shrink-0 text-red-600 dark:text-red-400 mt-0.5" />
            <div className="text-sm">
              <p className="font-semibold">
                {cart.warningMessage ||
                  `High AI Contract Risk Detected: ${highRiskCount} item${
                    highRiskCount === 1 ? "" : "s"
                  } in your requisition has an AI Risk Score below 60.`}
              </p>
              <p className="text-xs opacity-90 mt-0.5">
                Your approver will see this AI risk score during Purchase Order review.
              </p>
            </div>
          </div>
        )}

        {cart.exceedsRemainingBudget && (
          <div className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/90 dark:bg-amber-950/40 p-4 flex items-start gap-3 text-amber-900 dark:text-amber-100">
            <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400 mt-0.5" />
            <div className="text-sm">
              <p className="font-semibold">Estimated cost exceeds remaining department budget</p>
              <p className="text-xs opacity-90 mt-0.5">
                Approval may be blocked or delayed unless additional budget is allocated.
              </p>
            </div>
          </div>
        )}

        {cart.checkoutBlocked && (
          <div className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/90 dark:bg-amber-950/40 p-4 flex items-start gap-3 text-amber-900 dark:text-amber-100">
            <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400 mt-0.5" />
            <div className="text-sm">
              <p className="font-semibold">Checkout temporarily blocked</p>
              <p className="text-xs opacity-90 mt-0.5">
                One or more items in your cart is inactive or awaiting a completed SLA audit. Remove or update affected items before checking out.
              </p>
            </div>
          </div>
        )}

        {loading && (
          <div
            className="rounded-xl border p-10 flex items-center justify-center gap-2.5 text-sm"
            style={{
              backgroundColor: "var(--ps-surface)",
              borderColor: "var(--ps-border)",
              color: "var(--ps-text-muted)",
            }}
          >
            <Loader2 className="h-5 w-5 animate-spin" style={{ color: "var(--ps-accent-text)" }} />
            <span>Loading requisition cart...</span>
          </div>
        )}

        {!loading && error && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 dark:border-red-800/70 bg-red-50 dark:bg-red-950/50 p-4 flex items-center gap-2.5 text-sm text-red-700 dark:text-red-200"
          >
            <AlertCircle className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
            <span>{error}</span>
          </div>
        )}

        {!loading && !error && cart.items.length === 0 && (
          <div
            className="rounded-xl border p-12 text-center space-y-2"
            style={{
              backgroundColor: "var(--ps-surface)",
              borderColor: "var(--ps-border)",
            }}
          >
            <ShoppingCart
              className="h-8 w-8 mx-auto"
              style={{ color: "var(--ps-text-muted)" }}
            />
            <p className="text-sm font-semibold">Your requisition cart is empty</p>
            <p
              className="text-xs max-w-md mx-auto"
              style={{ color: "var(--ps-text-muted)" }}
            >
              Add audited SaaS seats from the Vendor Catalog or Vendor Shortlist to prepare a Purchase Order.
            </p>
          </div>
        )}

        {!loading && !error && cart.items.length > 0 && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
            <div
              className="lg:col-span-2 rounded-xl border divide-y transition-colors"
              style={{
                backgroundColor: "var(--ps-surface)",
                borderColor: "var(--ps-border)",
              }}
            >
              {cart.items.map((item, idx) => {
                const rowKey = getItemRowKey(item, idx);
                const isBusy = busyRowKey === rowKey;
                const unitPrice = getItemUnitPrice(item);
                const subtotal = getItemSubtotal(item);
                const notReady = item.auditStatus && item.auditStatus !== "READY";
                const currentSeats = getItemSeats(item);

                return (
                  <div
                    key={rowKey}
                    className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors"
                    style={{ borderColor: "var(--ps-border)" }}
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-semibold">{item.productName}</h2>
                        <span
                          className={`inline-flex rounded-full border px-2.5 py-0.5 font-mono text-xs font-semibold tabular-nums ${getRiskBadgeClass(
                            item.aiRiskScore,
                            item.aiRiskLevel
                          )}`}
                        >
                          {item.aiRiskScore !== null
                            ? `${item.aiRiskScore} · ${item.aiRiskLevel ?? ""}`
                            : "Pending Audit"}
                        </span>
                        {notReady && (
                          <span className="inline-flex rounded-full border border-amber-200 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/50 px-2.5 py-0.5 text-xs font-semibold text-amber-800 dark:text-amber-200">
                            {item.auditStatus}
                          </span>
                        )}
                      </div>
                      {item.vendorName && (
                        <p className="text-xs" style={{ color: "var(--ps-text-muted)" }}>
                          {item.vendorName}
                        </p>
                      )}
                      <p
                        className="font-mono text-xs tabular-nums"
                        style={{ color: "var(--ps-text-muted)" }}
                      >
                        Unit Price: ${unitPrice.toLocaleString()} / seat
                      </p>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                      <div
                        className="inline-flex items-center rounded-lg border"
                        style={{
                          backgroundColor: "var(--ps-surface-subtle)",
                          borderColor: "var(--ps-border)",
                        }}
                      >
                        <button
                          type="button"
                          disabled={isBusy || currentSeats <= 1}
                          onClick={() => void handleUpdateSeats(item, rowKey, currentSeats - 1)}
                          aria-label={`Decrease seats for ${item.productName}`}
                          className="p-2 disabled:opacity-40 rounded-l-lg transition-colors cursor-pointer disabled:cursor-not-allowed"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="px-3.5 font-mono text-sm font-semibold tabular-nums">
                          {currentSeats}
                        </span>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleUpdateSeats(item, rowKey, currentSeats + 1)}
                          aria-label={`Increase seats for ${item.productName}`}
                          className="p-2 disabled:opacity-40 rounded-r-lg transition-colors cursor-pointer disabled:cursor-not-allowed"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <div className="text-right min-w-[88px]">
                        <p className="font-mono text-sm font-bold tabular-nums">
                          ${subtotal.toLocaleString()}
                        </p>
                      </div>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleRemoveItem(item, rowKey)}
                        aria-label={`Remove ${item.productName}`}
                        className="p-2 rounded-lg border hover:bg-red-50 dark:hover:bg-red-950/50 hover:border-red-200 dark:hover:border-red-800/70 hover:text-red-600 dark:hover:text-red-300 disabled:opacity-40 transition-colors cursor-pointer disabled:cursor-not-allowed"
                        style={{
                          backgroundColor: "var(--ps-surface-subtle)",
                          borderColor: "var(--ps-border)",
                          color: "var(--ps-text-muted)",
                        }}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <form
              onSubmit={(e) => void handleCheckout(e)}
              className="rounded-xl border p-6 space-y-5 transition-colors"
              style={{
                backgroundColor: "var(--ps-surface)",
                borderColor: "var(--ps-border)",
              }}
            >
              <h2 className="text-base font-bold">Requisition &amp; Checkout</h2>

              <div
                className="space-y-2.5 text-sm border-b pb-4"
                style={{ borderColor: "var(--ps-border)" }}
              >
                <div
                  className="flex justify-between"
                  style={{ color: "var(--ps-text-muted)" }}
                >
                  <span>Line Items</span>
                  <span
                    className="font-mono font-semibold tabular-nums"
                    style={{ color: "var(--ps-text)" }}
                  >
                    {cart.itemCount ?? cart.items.length}
                  </span>
                </div>
                {typeof cart.departmentRemainingBudget === "number" && (
                  <div
                    className="flex justify-between"
                    style={{ color: "var(--ps-text-muted)" }}
                  >
                    <span>Department Remaining Budget</span>
                    <span
                      className="font-mono font-semibold tabular-nums"
                      style={{ color: "var(--ps-text)" }}
                    >
                      ${cart.departmentRemainingBudget.toLocaleString()}
                    </span>
                  </div>
                )}
                <div
                  className="flex justify-between font-bold text-base pt-1.5 border-t"
                  style={{ borderColor: "var(--ps-border)" }}
                >
                  <span>Total Estimated Cost</span>
                  <span className="font-mono tabular-nums">
                    ${Number(cart.totalEstimatedCost ?? 0).toLocaleString()}
                  </span>
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="contract-end-date"
                  className="block text-xs font-semibold uppercase tracking-wider"
                  style={{ color: "var(--ps-text-muted)" }}
                >
                  Contract End Date
                </label>
                <input
                  id="contract-end-date"
                  type="date"
                  required
                  value={contractEndDate}
                  onChange={(e) => setContractEndDate(e.target.value)}
                  className="w-full rounded-lg border px-3 py-2 text-sm transition-colors focus:outline-none focus:ring-2"
                  style={{
                    backgroundColor: "var(--ps-surface-subtle)",
                    borderColor: "var(--ps-border)",
                    color: "var(--ps-text)",
                  }}
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="requisition-justification"
                  className="block text-xs font-semibold uppercase tracking-wider"
                  style={{ color: "var(--ps-text-muted)" }}
                >
                  Business Justification
                </label>
                <textarea
                  id="requisition-justification"
                  rows={3}
                  required
                  placeholder="Describe why these seats are needed and how they align with team goals..."
                  value={justification}
                  onChange={(e) => setJustification(e.target.value)}
                  className="w-full rounded-lg border px-3 py-2 text-sm transition-colors focus:outline-none focus:ring-2"
                  style={{
                    backgroundColor: "var(--ps-surface-subtle)",
                    borderColor: "var(--ps-border)",
                    color: "var(--ps-text)",
                  }}
                />
              </div>

              <button
                type="submit"
                disabled={isCheckoutDisabled}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg disabled:opacity-50 text-white text-sm font-semibold px-4 py-2.5 transition-colors cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2"
                style={{ backgroundColor: "var(--ps-accent)" }}
              >
                {submittingCheckout ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Submitting Order...</span>
                  </>
                ) : (
                  <>
                    <span>Submit Requisition</span>
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>
            </form>
          </div>
        )}
      </div>
    </AppLayout>
  );
}