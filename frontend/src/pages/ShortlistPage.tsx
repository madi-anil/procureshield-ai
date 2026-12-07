import { useEffect, useState } from "react";
import axios from "axios";
import {
BookmarkCheck,
Trash2,
ShoppingCart,
Loader2,
AlertCircle,
CheckCircle2,
X,
} from "lucide-react";
import { apiClient } from "../api/apiClient";
import { AppLayout } from "../components/AppLayout";
import type { RiskLevel, WishlistItem } from "../types/catalog";

interface WishlistListPayload {
items?: WishlistItem[];
}

interface ApiErrorPayload {
message?: string;
}

interface ToastMessage {
type: "success" | "error";
text: string;
}

function getWishlistItemId(item: WishlistItem): number {
return item.wishlistItemId ?? item.id ?? 0;
}

function getRiskBadgeStyle(riskLevel: RiskLevel | null | undefined, score: number | null): string {
if (riskLevel === "LOW" || (score !== null && score >= 80)) {
return "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/70";
}
if (riskLevel === "MEDIUM" || (score !== null && score >= 60)) {
return "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/70";
}
if (riskLevel === "HIGH" || (score !== null && score < 60)) {
return "bg-red-50 text-red-700 border-red-200 dark:bg-red-950/50 dark:text-red-300 dark:border-red-800/70";
}
return "bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700";
}

function extractApiMessage(err: unknown, fallback: string): string {
if (axios.isAxiosError<ApiErrorPayload>(err)) {
return err.response?.data?.message || fallback;
}
return fallback;
}

export function ShortlistPage() {
const [items, setItems] = useState<WishlistItem[]>([]);
const [loading, setLoading] = useState<boolean>(true);
const [error, setError] = useState<string | null>(null);
const [busyId, setBusyId] = useState<number | null>(null);
const [toast, setToast] = useState<ToastMessage | null>(null);

async function loadShortlist() {
setLoading(true);
setError(null);
try {
  const res = await apiClient.get<WishlistListPayload | WishlistItem[]>("/wishlist");
  const list = Array.isArray(res.data) ? res.data : (res.data.items ?? []);
  setItems(list);
} catch (err) {
  setError(extractApiMessage(err, "Could not load your vendor shortlist."));
} finally {
  setLoading(false);
}
}

useEffect(() => {
void loadShortlist();
}, []);

async function handleRemove(item: WishlistItem) {
const id = getWishlistItemId(item);
if (!id) return;

setBusyId(id);
setToast(null);
try {
  await apiClient.delete(`/wishlist/${id}`);
  setItems((prev) => prev.filter((row) => getWishlistItemId(row) !== id));
  setToast({
    type: "success",
    text: `Removed ${item.productName} from your shortlist.`,
  });
} catch (err) {
  setToast({
    type: "error",
    text: extractApiMessage(err, "Failed to remove shortlist item."),
  });
} finally {
  setBusyId(null);
}
}

async function handleAddSeatToCart(item: WishlistItem) {
const id = getWishlistItemId(item);
setBusyId(id || -1);
setToast(null);
try {
  await apiClient.post("/cart/items", {
    productId: item.productId,
    seats: 1,
  });
  setToast({
    type: "success",
    text: `Added 1 seat of ${item.productName} to your requisition cart.`,
  });
} catch (err) {
  setToast({
    type: "error",
    text: extractApiMessage(err, "Could not add seat to requisition cart."),
  });
} finally {
  setBusyId(null);
}
}

return (
<AppLayout>
  <div className="space-y-6" style={{ color: "var(--ps-text)" }}>
    <div>
      <h1 className="text-2xl font-bold tracking-tight">Vendor Shortlist &amp; Comparison</h1>
      <p className="text-sm mt-0.5" style={{ color: "var(--ps-text-muted)" }}>
        Compare shortlisted SaaS tools, review AI risk scores, and add seats into your requisition cart.
      </p>
    </div>

    {toast && (
      <div
        role="status"
        className={`rounded-xl border p-3.5 flex items-center justify-between gap-3 text-sm ${
          toast.type === "success"
            ? "bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/50 dark:border-emerald-800/70 dark:text-emerald-200"
            : "bg-red-50 border-red-200 text-red-800 dark:bg-red-950/50 dark:border-red-800/70 dark:text-red-200"
        }`}
      >
        <div className="flex items-center gap-2">
          {toast.type === "success" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
          )}
          <span>{toast.text}</span>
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

    {loading && (
      <div
        className="rounded-xl border p-10 flex items-center justify-center gap-2 text-sm"
        style={{
          backgroundColor: "var(--ps-surface)",
          borderColor: "var(--ps-border)",
          color: "var(--ps-text-muted)",
        }}
      >
        <Loader2 className="h-5 w-5 animate-spin" style={{ color: "var(--ps-accent-text)" }} />
        <span>Loading shortlisted vendors...</span>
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

    {!loading && !error && items.length === 0 && (
      <div
        className="rounded-xl border p-10 text-center space-y-2"
        style={{
          backgroundColor: "var(--ps-surface)",
          borderColor: "var(--ps-border)",
        }}
      >
        <BookmarkCheck
          className="h-8 w-8 mx-auto"
          style={{ color: "var(--ps-text-muted)" }}
        />
        <p className="text-sm font-medium">Your shortlist is empty</p>
        <p className="text-xs" style={{ color: "var(--ps-text-muted)" }}>
          Bookmark SaaS products from the Vendor Catalog to compare pricing and AI risk scores here.
        </p>
      </div>
    )}

    {!loading && !error && items.length > 0 && (
      <div
        className="rounded-xl border overflow-x-auto transition-colors"
        style={{
          backgroundColor: "var(--ps-surface)",
          borderColor: "var(--ps-border)",
        }}
      >
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr
              className="border-b text-xs uppercase tracking-wider"
              style={{
                backgroundColor: "var(--ps-surface-subtle)",
                borderColor: "var(--ps-border)",
                color: "var(--ps-text-muted)",
              }}
            >
              <th className="py-3 px-4">Product &amp; Vendor</th>
              <th className="py-3 px-4">Category</th>
              <th className="py-3 px-4">Seat Price</th>
              <th className="py-3 px-4">AI Risk</th>
              <th className="py-3 px-4">Notes</th>
              <th className="py-3 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y" style={{ borderColor: "var(--ps-border)" }}>
            {items.map((item, idx) => {
              const id = getWishlistItemId(item);
              const isBusy = busyId === (id || -1);

              return (
                <tr key={`${item.productId}-${id || idx}`}>
                  <td className="py-3.5 px-4">
                    <p className="font-semibold">{item.productName}</p>
                    {item.vendorName && (
                      <p className="text-xs" style={{ color: "var(--ps-text-muted)" }}>
                        {item.vendorName}
                      </p>
                    )}
                  </td>
                  <td className="py-3.5 px-4" style={{ color: "var(--ps-text-muted)" }}>
                    {item.category ?? "—"}
                  </td>
                  <td className="py-3.5 px-4 font-mono font-semibold tabular-nums">
                    {item.pricePerSeat !== undefined
                      ? `$${item.pricePerSeat.toLocaleString()}`
                      : "—"}
                  </td>
                  <td className="py-3.5 px-4">
                    <span
                      className={`inline-flex text-xs font-semibold px-2.5 py-1 rounded-full border ${getRiskBadgeStyle(
                        item.aiRiskLevel,
                        item.aiRiskScore
                      )}`}
                    >
                      {item.aiRiskScore !== null
                        ? `${item.aiRiskScore} · ${item.aiRiskLevel ?? ""}`
                        : "Pending"}
                    </span>
                  </td>
                  <td
                    className="py-3.5 px-4 text-xs max-w-xs"
                    style={{ color: "var(--ps-text-muted)" }}
                  >
                    {item.notes || "—"}
                  </td>
                  <td className="py-3.5 px-4">
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleAddSeatToCart(item)}
                        className="inline-flex items-center gap-1 rounded-lg disabled:opacity-50 text-white text-xs font-semibold px-3 py-1.5 transition-colors cursor-pointer whitespace-nowrap"
                        style={{ backgroundColor: "var(--ps-accent)" }}
                      >
                        <ShoppingCart className="h-3.5 w-3.5" />
                        <span>+1 Seat</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy || !id}
                        onClick={() => void handleRemove(item)}
                        aria-label={`Remove ${item.productName}`}
                        className="inline-flex items-center justify-center rounded-lg border hover:bg-red-50 dark:hover:bg-red-950/50 hover:border-red-200 dark:hover:border-red-800/70 hover:text-red-600 dark:hover:text-red-300 disabled:opacity-40 p-1.5 transition-colors cursor-pointer"
                        style={{
                          backgroundColor: "var(--ps-surface-subtle)",
                          borderColor: "var(--ps-border)",
                          color: "var(--ps-text-muted)",
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    )}
  </div>
</AppLayout>
);
}