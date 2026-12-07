import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import axios from "axios";
import {
Search,
ShieldAlert,
Bookmark,
ShoppingCart,
FileCheck2,
Upload,
RotateCcw,
X,
Loader2,
AlertCircle,
CheckCircle2,
} from "lucide-react";
import { apiClient } from "../api/apiClient";
import { useAuth } from "../context/AuthContext";
import { AppLayout } from "../components/AppLayout";
import type {
ProductItem,
ProductListResponse,
RiskLevel,
RiskScorecardResponse,
} from "../types/catalog";

interface ApiErrorPayload {
message?: string;
}

interface ToastMessage {
type: "success" | "error";
text: string;
}

type PaginatedProductsPayload =
| ProductItem[]
| (ProductListResponse & {
  content?: ProductItem[];
  items?: ProductItem[];
});

type ExtendedRiskScorecardResponse = RiskScorecardResponse & {
auditStatus?: string | null;
auditFailureReason?: string | null;
};

const MAX_SLA_BYTES = 10 * 1024 * 1024;
const PAGE_SIZE = 12;
const POLL_INTERVAL_MS = 3000;
const MAX_POLL_ATTEMPTS = 10;

function getProductId(item: ProductItem): number {
return item.productId ?? item.id ?? 0;
}

function extractProductList(payload: PaginatedProductsPayload | null | undefined): ProductItem[] {
if (!payload) return [];
if (Array.isArray(payload)) return payload;
if (Array.isArray(payload.content)) return payload.content;
if (Array.isArray(payload.items)) return payload.items;
return [];
}

function getRiskBadgeStyle(riskLevel: RiskLevel | null, score: number | null): string {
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

function getAuditStatusBadgeStyle(auditStatus?: string | null): string {
switch (auditStatus) {
case "READY":
  return "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/70";
case "AUDITING":
  return "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800/70";
case "FAILED":
  return "bg-red-50 text-red-700 border-red-200 dark:bg-red-950/50 dark:text-red-300 dark:border-red-800/70";
case "MANUAL_REVIEW_REQUIRED":
  return "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/70";
default:
  return "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700";
}
}

function getContractStatusBadge(contractEndDate?: string | null): {
label: string;
className: string;
} | null {
if (!contractEndDate) return null;
const target = new Date(contractEndDate);
if (Number.isNaN(target.getTime())) return null;

const now = new Date();
const diffDays = Math.ceil((target.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));

if (diffDays < 0) {
return {
  label: "Contract Expired",
  className:
    "bg-red-50 text-red-700 border-red-200 dark:bg-red-950/50 dark:text-red-300 dark:border-red-800/70",
};
}
if (diffDays <= 30) {
return {
  label: `Renews in ${diffDays}d`,
  className:
    "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/70",
};
}
return {
label: `Ends ${contractEndDate}`,
className:
  "bg-slate-50 text-slate-700 border-slate-200 dark:bg-slate-800/80 dark:text-slate-300 dark:border-slate-700",
};
}

function extractApiMessage(err: unknown, fallback: string): string {
if (axios.isAxiosError<ApiErrorPayload>(err)) {
return err.response?.data?.message || fallback;
}
return fallback;
}

function validateSlaPdfFile(file: File): string | null {
const isPdfMime = file.type === "application/pdf";
const isPdfName = file.name.toLowerCase().endsWith(".pdf");
if (!isPdfMime && !isPdfName) {
return "Please select a valid PDF file (.pdf, application/pdf).";
}
if (file.size <= 0) {
return "The selected SLA PDF file is empty.";
}
if (file.size > MAX_SLA_BYTES) {
return "SLA PDF file size must be 10 MB or smaller.";
}
return null;
}

export function CatalogPage() {
const { user } = useAuth();
const role = user?.role;
const canManageAudits = role === "ROLE_AUDITOR" || role === "ROLE_PROCUREMENT_ADMIN";
const canBuyOrShortlist =
role === "ROLE_EMPLOYEE" ||
role === "ROLE_DEPARTMENT_HEAD" ||
role === "ROLE_PROCUREMENT_ADMIN";

const [products, setProducts] = useState<ProductItem[]>([]);
const [loading, setLoading] = useState<boolean>(true);
const [error, setError] = useState<string | null>(null);
const [toast, setToast] = useState<ToastMessage | null>(null);

const [searchTerm, setSearchTerm] = useState<string>("");
const [debouncedSearch, setDebouncedSearch] = useState<string>("");
const [selectedCategory, setSelectedCategory] = useState<string>("ALL");
const [riskLevelFilter, setRiskLevelFilter] = useState<string>("ALL");
const [page, setPage] = useState<number>(0);
const [totalPages, setTotalPages] = useState<number>(0);
const [apiCategories, setApiCategories] = useState<string[]>([]);

const [bookmarkedIds, setBookmarkedIds] = useState<Set<number>>(() => new Set<number>());
const [busyProductId, setBusyProductId] = useState<number | null>(null);
const [uploadingProductId, setUploadingProductId] = useState<number | null>(null);
const [retryingProductId, setRetryingProductId] = useState<number | null>(null);
const [pollingProductIds, setPollingProductIds] = useState<Set<number>>(() => new Set<number>());

const [scorecardOpen, setScorecardOpen] = useState<boolean>(false);
const [scorecardLoading, setScorecardLoading] = useState<boolean>(false);
const [scorecardError, setScorecardError] = useState<string | null>(null);
const [activeScorecard, setActiveScorecard] = useState<ExtendedRiskScorecardResponse | null>(
null
);

const fileInputRef = useRef<HTMLInputElement | null>(null);
const pendingUploadProductRef = useRef<ProductItem | null>(null);
const pollTimersRef = useRef(new Map());

useEffect(() => {
const timers = pollTimersRef.current;
return () => {
  timers.forEach((timerId: number) => window.clearTimeout(timerId));
  timers.clear();
};
}, []);

function stopPollingProduct(productId: number) {
const existing = pollTimersRef.current.get(productId);
if (existing !== undefined) {
  window.clearTimeout(existing);
  pollTimersRef.current.delete(productId);
}
setPollingProductIds((prev) => {
  if (!prev.has(productId)) return prev;
  const next = new Set<number>(prev);
  next.delete(productId);
  return next;
});
}

function mergeUpdatedProduct(updated: ProductItem) {
const targetId = getProductId(updated);
setProducts((prev) =>
  prev.map((item) => {
    if (getProductId(item) !== targetId) return item;
    return {
      ...item,
      ...updated,
      id: updated.id ?? item.id,
      productId: updated.productId ?? item.productId,
    };
  })
);
}

function startPollingProductAudit(productId: number) {
stopPollingProduct(productId);
setPollingProductIds((prev) => {
  const next = new Set<number>(prev);
  next.add(productId);
  return next;
});

let attempts = 0;

const scheduleNext = () => {
  const timerId = window.setTimeout(async () => {
    attempts += 1;
    try {
      const res = await apiClient.get<ProductItem>(`/products/${productId}`);
      const latest = res.data;
      mergeUpdatedProduct(latest);

      if (latest.auditStatus && (latest.auditStatus as string) !== "AUDITING") {
        stopPollingProduct(productId);
        if ((latest.auditStatus as string) === "READY") {
          setToast({
            type: "success",
            text: `AI audit completed for ${latest.productName} (Score ${
              latest.aiRiskScore ?? "N/A"
            }).`,
          });
        } else if (
          (latest.auditStatus as string) === "FAILED" ||
          (latest.auditStatus as string) === "MANUAL_REVIEW_REQUIRED"
        ) {
          setToast({
            type: "error",
            text: `${latest.productName} audit ended in ${latest.auditStatus}. Open Risk Scorecard or Retry AI Audit.`,
          });
        }
        return;
      }
    } catch {
      // Keep polling until max attempts or manual refresh
    }

    if (attempts < MAX_POLL_ATTEMPTS) {
      scheduleNext();
    } else {
      stopPollingProduct(productId);
    }
  }, POLL_INTERVAL_MS);

  pollTimersRef.current.set(productId, timerId);
};

scheduleNext();
}

useEffect(() => {
const timer = window.setTimeout(() => {
  setDebouncedSearch(searchTerm.trim().toLowerCase());
  setPage(0);
}, 300);
return () => window.clearTimeout(timer);
}, [searchTerm]);

useEffect(() => {
let active = true;

async function fetchCatalog() {
  setLoading(true);
  setError(null);
  try {
    const params: Record<string, string | number> = {
      page,
      size: PAGE_SIZE,
      sort: "productName,asc",
    };
    if (selectedCategory !== "ALL") {
      params.category = selectedCategory;
    }
    if (riskLevelFilter !== "ALL") {
      params.riskLevel = riskLevelFilter;
    }
    if (debouncedSearch) {
      params.search = debouncedSearch;
    }

    const res = await apiClient.get<PaginatedProductsPayload>("/products", { params });
    if (active) {
      setProducts(extractProductList(res.data));
      setTotalPages(
        !Array.isArray(res.data) &&
          typeof (res.data as unknown as { totalPages?: unknown })?.totalPages === "number"
          ? (res.data as unknown as { totalPages: number }).totalPages
          : 0
      );
    }
  } catch (err) {
    if (!active) return;
    setError(extractApiMessage(err, "Failed to load vendor catalog."));
  } finally {
    if (active) {
      setLoading(false);
    }
  }
}

void fetchCatalog();
return () => {
  active = false;
};
}, [selectedCategory, riskLevelFilter, debouncedSearch, page]);

useEffect(() => {
let active = true;
apiClient
  .get<string[]>("/products/categories")
  .then((res) => {
    if (active && Array.isArray(res.data)) {
      setApiCategories(res.data.filter(Boolean));
    }
  })
  .catch(() => {
    // Fallback to categories present on loaded page
  });
return () => {
  active = false;
};
}, []);

const categories = useMemo<string[]>(() => {
const set = new Set<string>(["ALL", ...apiCategories]);
products.forEach((product) => {
  if (product.category) {
    set.add(product.category);
  }
});
return Array.from(set);
}, [products, apiCategories]);

const filteredProducts = useMemo<ProductItem[]>(() => {
if (!debouncedSearch) return products;
return products.filter(
  (item) =>
    (item.productName ?? "").toLowerCase().includes(debouncedSearch) ||
    (item.vendorName ?? "").toLowerCase().includes(debouncedSearch) ||
    (item.category ?? "").toLowerCase().includes(debouncedSearch)
);
}, [products, debouncedSearch]);

function triggerSlaFilePicker(product: ProductItem) {
if (!canManageAudits) return;
pendingUploadProductRef.current = product;
if (fileInputRef.current) {
  fileInputRef.current.value = "";
  fileInputRef.current.click();
}
}

async function handleSlaFileSelected(event: ChangeEvent<HTMLInputElement>) {
const file = event.target.files?.[0];
const targetProduct = pendingUploadProductRef.current;
pendingUploadProductRef.current = null;

if (!file || !targetProduct) return;
const productId = getProductId(targetProduct);
if (!productId) return;

const validationError = validateSlaPdfFile(file);
if (validationError) {
  setToast({
    type: "error",
    text: validationError,
  });
  return;
}

setUploadingProductId(productId);
setToast(null);

try {
  const formData = new FormData();
  formData.append("file", file);

  const res = await apiClient.post<Partial<ProductItem> & { message?: string }>(
    `/products/${productId}/upload-sla`,
    formData,
    {
      headers: {
        "Content-Type": "multipart/form-data",
      },
    }
  );

  mergeUpdatedProduct({
    ...targetProduct,
    ...res.data,
    auditStatus: (res.data?.auditStatus ?? "AUDITING") as ProductItem["auditStatus"],
    aiRiskScore: null,
    aiRiskLevel: null,
  });

  setToast({
    type: "success",
    text:
      res.data?.message ||
      `SLA PDF uploaded for ${targetProduct.productName}. AI audit is now AUDITING...`,
  });

  startPollingProductAudit(productId);
} catch (err) {
  const backendMessage = axios.isAxiosError<ApiErrorPayload>(err)
    ? err.response?.data?.message
    : undefined;
  setToast({
    type: "error",
    text:
      backendMessage ||
      extractApiMessage(
        err,
        "Failed to upload SLA PDF. Check file format/size and backend AI/R2 configuration."
      ),
  });
} finally {
  setUploadingProductId(null);
}
}

async function handleRetryAudit(product: ProductItem) {
if (!canManageAudits) return;
const productId = getProductId(product);
if (!productId) return;

setRetryingProductId(productId);
setToast(null);

try {
  const res = await apiClient.post<Partial<ProductItem> & { message?: string }>(
    `/products/${productId}/retry-audit`
  );

  mergeUpdatedProduct({
    ...product,
    ...res.data,
    auditStatus: (res.data?.auditStatus ?? "AUDITING") as ProductItem["auditStatus"],
    aiRiskScore: null,
    aiRiskLevel: null,
  });

  setToast({
    type: "success",
    text:
      res.data?.message ||
      `AI SLA audit re-queued for ${product.productName}. Status: AUDITING.`,
  });

  startPollingProductAudit(productId);
} catch (err) {
  setToast({
    type: "error",
    text: extractApiMessage(
      err,
      "Could not retry AI audit. Ensure an SLA PDF exists and Gemini/R2 settings are configured."
    ),
  });
} finally {
  setRetryingProductId(null);
}
}

async function handleOpenScorecard(product: ProductItem) {
const id = getProductId(product);
if (!id) return;

setScorecardOpen(true);
setScorecardLoading(true);
setScorecardError(null);
setActiveScorecard(null);

try {
  const res = await apiClient.get<ExtendedRiskScorecardResponse>(
    `/products/${id}/risk-scorecard`
  );
  setActiveScorecard({
    ...res.data,
    auditStatus: res.data.auditStatus ?? product.auditStatus ?? null,
  });
} catch (err) {
  setScorecardError(
    extractApiMessage(err, "Risk scorecard is unavailable for this product.")
  );
} finally {
  setScorecardLoading(false);
}
}

async function handleBookmark(product: ProductItem) {
const id = getProductId(product);
if (!id) return;

setBusyProductId(id);
setToast(null);
try {
  await apiClient.post("/wishlist", {
    productId: id,
  });
  setBookmarkedIds((prev) => {
    const next = new Set<number>(prev);
    next.add(id);
    return next;
  });
  setToast({
    type: "success",
    text: `${product.productName} added to your Vendor Shortlist.`,
  });
} catch (err) {
  if (axios.isAxiosError<ApiErrorPayload>(err) && err.response?.status === 409) {
    setBookmarkedIds((prev) => {
      const next = new Set<number>(prev);
      next.add(id);
      return next;
    });
    setToast({
      type: "success",
      text: `${product.productName} is already in your shortlist.`,
    });
  } else {
    setToast({
      type: "error",
      text: extractApiMessage(err, "Could not bookmark vendor."),
    });
  }
} finally {
  setBusyProductId(null);
}
}

async function handleAddToCart(product: ProductItem) {
const id = getProductId(product);
if (!id || (product.auditStatus as string) !== "READY") return;

setBusyProductId(id);
setToast(null);
try {
  await apiClient.post("/cart/items", {
    productId: id,
    seats: 1,
  });
  setToast({
    type: "success",
    text: `Added 1 seat of ${product.productName} to your requisition cart.`,
  });
} catch (err) {
  setToast({
    type: "error",
    text: extractApiMessage(err, "Unable to add seat to requisition cart."),
  });
} finally {
  setBusyProductId(null);
}
}

const flaggedClauses: string[] = activeScorecard?.scorecard?.flaggedClauses ?? [];
const scorecardAuditStatus = activeScorecard?.auditStatus ?? null;
const scorecardFailureReason = activeScorecard?.auditFailureReason ?? null;

return (
<AppLayout>
  <div className="space-y-6" style={{ color: "var(--ps-text)" }}>
    <input
      ref={fileInputRef}
      type="file"
      accept="application/pdf,.pdf"
      onChange={(e) => void handleSlaFileSelected(e)}
      className="hidden"
    />

    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          Enterprise SaaS Catalog
        </h1>
        <p className="text-sm mt-0.5" style={{ color: "var(--ps-text-muted)" }}>
          Review AI contract risk scores, inspect SLA scorecards, and shortlist or add seats.
        </p>
      </div>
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

    <div
      className="rounded-xl border p-4 sm:p-5 space-y-4 transition-colors"
      style={{
        backgroundColor: "var(--ps-surface)",
        borderColor: "var(--ps-border)",
      }}
    >
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1">
          <Search
            className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            style={{ color: "var(--ps-text-muted)" }}
          />
          <input
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Filter catalog by vendor, tool, or category..."
            className="w-full rounded-lg border pl-9 pr-3 py-2 text-sm transition-colors focus:outline-none focus:ring-2"
            style={{
              backgroundColor: "var(--ps-surface-subtle)",
              borderColor: "var(--ps-border)",
              color: "var(--ps-text)",
            }}
          />
        </div>

        <div className="md:w-52 shrink-0">
          <select
            aria-label="Filter by AI Risk Level"
            value={riskLevelFilter}
            onChange={(e) => {
              setRiskLevelFilter(e.target.value);
              setPage(0);
            }}
            className="w-full rounded-lg border px-3 py-2 text-sm font-medium transition-colors focus:outline-none focus:ring-2 cursor-pointer"
            style={{
              backgroundColor: "var(--ps-surface-subtle)",
              borderColor: "var(--ps-border)",
              color: "var(--ps-text)",
            }}
          >
            <option value="ALL">All Risk Levels</option>
            <option value="LOW">LOW Risk</option>
            <option value="MEDIUM">MEDIUM Risk</option>
            <option value="HIGH">HIGH Risk</option>
          </select>
        </div>
      </div>

      <div
        className="flex flex-wrap items-center gap-1.5 pt-2 border-t"
        style={{ borderColor: "var(--ps-border)" }}
      >
        {categories.map((cat) => {
          const isSelected = selectedCategory === cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => {
                setSelectedCategory(cat);
                setPage(0);
              }}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap border"
              style={
                isSelected
                  ? {
                      backgroundColor: "var(--ps-accent)",
                      borderColor: "var(--ps-accent)",
                      color: "#ffffff",
                    }
                  : {
                      backgroundColor: "var(--ps-surface-subtle)",
                      borderColor: "var(--ps-border)",
                      color: "var(--ps-text-muted)",
                    }
              }
            >
              {cat === "ALL" ? "All Categories" : cat}
            </button>
          );
        })}
      </div>
    </div>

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
        <span>Loading SaaS catalog...</span>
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

    {!loading && !error && filteredProducts.length === 0 && (
      <div
        className="rounded-xl border p-10 text-center space-y-3"
        style={{
          backgroundColor: "var(--ps-surface)",
          borderColor: "var(--ps-border)",
        }}
      >
        <p className="text-base font-semibold">No matching SaaS or AI tools found</p>
        <p className="text-xs" style={{ color: "var(--ps-text-muted)" }}>
          Adjust your search query, category, or risk score filter to inspect other catalog vendors.
        </p>
        <button
          type="button"
          onClick={() => {
            setSearchTerm("");
            setSelectedCategory("ALL");
            setRiskLevelFilter("ALL");
            setPage(0);
          }}
          className="inline-flex items-center rounded-lg text-white px-4 py-2 text-xs font-semibold transition-colors cursor-pointer"
          style={{ backgroundColor: "var(--ps-accent)" }}
        >
          Reset Filters
        </button>
      </div>
    )}

    {!loading && !error && filteredProducts.length > 0 && (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 items-stretch">
        {filteredProducts.map((item, index) => {
          const id = getProductId(item);
          const status = item.auditStatus as string | null | undefined;
          const isReady = status === "READY";
          const isAuditing = status === "AUDITING" || pollingProductIds.has(id);
          const canRetryAudit =
            status === "FAILED" || status === "MANUAL_REVIEW_REQUIRED";
          const isBookmarked = bookmarkedIds.has(id);
          const isCartOrBookmarkBusy = busyProductId === id;
          const isUploading = uploadingProductId === id;
          const isRetrying = retryingProductId === id;
          const isAdminActionBusy = isUploading || isRetrying || isAuditing;
          const unitPrice = Number(item.pricePerSeat ?? 0);
          const tier = (item.planTier ?? "ENTERPRISE").toUpperCase();
          const expiryBadge = getContractStatusBadge(item.contractEndDate);

          return (
            <article
              key={`${item.productName ?? "product"}-${id || index}`}
              className="rounded-xl border p-5 flex flex-col justify-between gap-4 transition-colors"
              style={{
                backgroundColor: "var(--ps-surface)",
                borderColor: "var(--ps-border)",
              }}
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2.5">
                  <div className="min-w-0">
                    <p
                      className="text-xs font-semibold truncate"
                      style={{ color: "var(--ps-accent-text)" }}
                    >
                      {item.category}
                    </p>
                    <h2 className="text-base font-bold mt-0.5 leading-snug">
                      {item.productName}
                    </h2>
                    <p
                      className="text-xs mt-0.5 truncate"
                      style={{ color: "var(--ps-text-muted)" }}
                    >
                      {item.vendorName}
                    </p>
                  </div>

                  <div className="flex flex-col items-end gap-1.5 shrink-0">
                    {item.aiRiskScore !== null && item.aiRiskScore !== undefined ? (
                      <span
                        className={`inline-flex rounded-full border px-2.5 py-0.5 font-mono text-xs font-semibold tabular-nums whitespace-nowrap ${getRiskBadgeStyle(
                          item.aiRiskLevel,
                          item.aiRiskScore
                        )}`}
                      >
                        {item.aiRiskScore} · {item.aiRiskLevel ?? ""}
                      </span>
                    ) : null}

                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold whitespace-nowrap ${getAuditStatusBadgeStyle(
                        status
                      )}`}
                    >
                      {isAuditing && <Loader2 className="h-3 w-3 animate-spin" />}
                      <span>{status ?? "PENDING_UPLOAD"}</span>
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className="rounded-md border px-2 py-0.5 text-[11px] font-semibold"
                    style={{
                      backgroundColor: "var(--ps-surface-subtle)",
                      borderColor: "var(--ps-border)",
                      color: "var(--ps-text)",
                    }}
                  >
                    {tier}
                  </span>
                  {expiryBadge && (
                    <span
                      className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${expiryBadge.className}`}
                    >
                      {expiryBadge.label}
                    </span>
                  )}
                  {typeof item.monthlySpendCap === "number" &&
                    item.monthlySpendCap > 0 && (
                      <span
                        className="rounded-md border px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums"
                        style={{
                          backgroundColor: "var(--ps-surface-subtle)",
                          borderColor: "var(--ps-border)",
                          color: "var(--ps-text)",
                        }}
                      >
                        Cap ${item.monthlySpendCap.toLocaleString()}/mo
                      </span>
                    )}
                </div>

                {item.description && (
                  <p
                    className="text-xs leading-relaxed line-clamp-2"
                    style={{ color: "var(--ps-text-muted)" }}
                  >
                    {item.description}
                  </p>
                )}

                <div
                  className="flex items-baseline justify-between pt-2.5 border-t"
                  style={{ borderColor: "var(--ps-border)" }}
                >
                  <span className="font-mono text-lg font-bold tabular-nums">
                    ${unitPrice.toLocaleString()}
                  </span>
                  <span className="text-xs" style={{ color: "var(--ps-text-muted)" }}>
                    per seat / {item.billingCycle ?? "ANNUAL"}
                  </span>
                </div>
              </div>

              <div
                className="space-y-2 pt-3 border-t"
                style={{ borderColor: "var(--ps-border)" }}
              >
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleOpenScorecard(item)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border text-xs font-semibold py-2 px-3 transition-colors cursor-pointer whitespace-nowrap"
                    style={{
                      backgroundColor: "var(--ps-surface-subtle)",
                      borderColor: "var(--ps-border)",
                      color: "var(--ps-text)",
                    }}
                  >
                    <FileCheck2
                      className="h-3.5 w-3.5 shrink-0"
                      style={{ color: "var(--ps-accent-text)" }}
                    />
                    <span>Risk Scorecard</span>
                  </button>

                  {canBuyOrShortlist && (
                    <button
                      type="button"
                      disabled={isCartOrBookmarkBusy}
                      onClick={() => void handleBookmark(item)}
                      title="Bookmark to Vendor Shortlist"
                      aria-label={`Bookmark ${item.productName}`}
                      className="inline-flex items-center justify-center rounded-lg border px-3 py-2 text-xs font-semibold transition-colors cursor-pointer shrink-0"
                      style={
                        isBookmarked
                          ? {
                              backgroundColor: "var(--ps-accent-soft)",
                              borderColor: "var(--ps-accent)",
                              color: "var(--ps-accent-text)",
                            }
                          : {
                              backgroundColor: "var(--ps-surface-subtle)",
                              borderColor: "var(--ps-border)",
                              color: "var(--ps-text)",
                            }
                      }
                    >
                      <Bookmark className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {canManageAudits && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isAdminActionBusy}
                      onClick={() => triggerSlaFilePicker(item)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border disabled:opacity-50 text-xs font-semibold py-1.5 px-3 transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
                      style={{
                        backgroundColor: "var(--ps-accent-soft)",
                        borderColor: "var(--ps-border)",
                        color: "var(--ps-accent-text)",
                      }}
                    >
                      {isUploading ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Upload className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {isUploading
                          ? "Uploading..."
                          : status === "PENDING_UPLOAD"
                            ? "Upload SLA PDF"
                            : "Re-upload SLA PDF"}
                      </span>
                    </button>

                    {canRetryAudit && (
                      <button
                        type="button"
                        disabled={isAdminActionBusy}
                        onClick={() => void handleRetryAudit(item)}
                        title="Retry AI SLA Audit"
                        className="inline-flex items-center justify-center gap-1 rounded-lg border border-amber-300 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-900/50 disabled:opacity-50 text-amber-800 dark:text-amber-200 text-xs font-semibold py-1.5 px-2.5 transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
                      >
                        {isRetrying ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <RotateCcw className="h-3.5 w-3.5" />
                        )}
                        <span>Retry AI Audit</span>
                      </button>
                    )}
                  </div>
                )}

                {canBuyOrShortlist && (
                  <button
                    type="button"
                    disabled={!isReady || isCartOrBookmarkBusy || isAuditing}
                    title={
                      !isReady
                        ? "SLA risk audit not complete"
                        : `Add ${item.productName} to requisition cart`
                    }
                    onClick={() => void handleAddToCart(item)}
                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg disabled:opacity-50 text-white text-xs font-semibold py-2 px-3 transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
                    style={{
                      backgroundColor: isReady ? "var(--ps-accent)" : "var(--ps-surface-subtle)",
                      color: isReady ? "#ffffff" : "var(--ps-text-muted)",
                    }}
                  >
                    {isCartOrBookmarkBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <ShoppingCart className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {isCartOrBookmarkBusy
                        ? "Adding..."
                        : isReady
                          ? "Add to Requisition"
                          : isAuditing
                            ? "Auditing SLA..."
                            : "Audit Pending"}
                    </span>
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>
    )}

    {totalPages > 1 && (
      <div
        className="flex items-center justify-between pt-2 text-xs font-medium"
        style={{ color: "var(--ps-text-muted)" }}
      >
        <span className="font-mono tabular-nums">
          Page {page + 1} of {totalPages}
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={page <= 0}
            onClick={() => setPage((p) => Math.max(0, p - 1))}
            className="rounded-lg border px-3 py-1.5 font-semibold disabled:opacity-50 transition-colors cursor-pointer disabled:cursor-not-allowed"
            style={{
              backgroundColor: "var(--ps-surface)",
              borderColor: "var(--ps-border)",
              color: "var(--ps-text)",
            }}
          >
            Previous
          </button>
          <button
            type="button"
            disabled={page + 1 >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
            className="rounded-lg border px-3 py-1.5 font-semibold disabled:opacity-50 transition-colors cursor-pointer disabled:cursor-not-allowed"
            style={{
              backgroundColor: "var(--ps-surface)",
              borderColor: "var(--ps-border)",
              color: "var(--ps-text)",
            }}
          >
            Next
          </button>
        </div>
      </div>
    )}

    {scorecardOpen && (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <div
          className="fixed inset-0 bg-slate-950/60"
          onClick={() => setScorecardOpen(false)}
          aria-hidden="true"
        />
        <div
          className="relative z-10 rounded-2xl border max-w-lg w-full shadow-xl overflow-hidden"
          style={{
            backgroundColor: "var(--ps-surface)",
            borderColor: "var(--ps-border)",
            color: "var(--ps-text)",
          }}
        >
          <div
            className="px-6 py-4 border-b flex items-start justify-between gap-3"
            style={{ borderColor: "var(--ps-border)" }}
          >
            <div className="flex items-center gap-2">
              <ShieldAlert
                className="h-5 w-5 shrink-0"
                style={{ color: "var(--ps-accent-text)" }}
              />
              <h3 className="text-base font-bold">AI Contract Risk Scorecard</h3>
            </div>
            <button
              type="button"
              onClick={() => setScorecardOpen(false)}
              aria-label="Close scorecard modal"
              className="rounded-lg border p-1.5 transition-colors cursor-pointer"
              style={{
                backgroundColor: "var(--ps-surface-subtle)",
                borderColor: "var(--ps-border)",
                color: "var(--ps-text-muted)",
              }}
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="p-6 space-y-4 text-sm">
            {scorecardLoading && (
              <div
                className="py-8 flex items-center justify-center gap-2 text-sm"
                style={{ color: "var(--ps-text-muted)" }}
              >
                <Loader2
                  className="h-5 w-5 animate-spin"
                  style={{ color: "var(--ps-accent-text)" }}
                />
                <span>Fetching compliance scorecard...</span>
              </div>
            )}

            {!scorecardLoading && scorecardError && (
              <div className="rounded-lg border border-red-200 dark:border-red-800/70 bg-red-50 dark:bg-red-950/50 p-3.5 text-xs text-red-700 dark:text-red-200">
                {scorecardError}
              </div>
            )}

            {!scorecardLoading && !scorecardError && activeScorecard && (
              <div className="space-y-3.5">
                <div
                  className="flex items-center justify-between gap-3 rounded-xl p-3.5 border"
                  style={{
                    backgroundColor: "var(--ps-surface-subtle)",
                    borderColor: "var(--ps-border)",
                  }}
                >
                  <div className="min-w-0">
                    <p className="font-semibold truncate">{activeScorecard.productName}</p>
                    <p
                      className="text-xs truncate"
                      style={{ color: "var(--ps-text-muted)" }}
                    >
                      {activeScorecard.vendorName}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {scorecardAuditStatus && (
                      <span
                        className={`font-mono text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${getAuditStatusBadgeStyle(
                          scorecardAuditStatus
                        )}`}
                      >
                        {scorecardAuditStatus}
                      </span>
                    )}
                    <span
                      className={`font-mono text-xs font-semibold tabular-nums px-2.5 py-1 rounded-full border ${getRiskBadgeStyle(
                        activeScorecard.aiRiskLevel,
                        activeScorecard.aiRiskScore
                      )}`}
                    >
                      {activeScorecard.aiRiskScore ?? "N/A"} ·{" "}
                      {activeScorecard.aiRiskLevel ?? ""}
                    </span>
                  </div>
                </div>

                {(scorecardAuditStatus === "FAILED" ||
                  scorecardAuditStatus === "MANUAL_REVIEW_REQUIRED" ||
                  scorecardFailureReason) && (
                  <div
                    role="alert"
                    className="rounded-lg border border-red-200 dark:border-red-800/70 bg-red-50 dark:bg-red-950/50 p-3.5 space-y-1 text-xs text-red-800 dark:text-red-200"
                  >
                    <p className="font-semibold">
                      Audit Status: {scorecardAuditStatus ?? "ATTENTION REQUIRED"}
                    </p>
                    <p>
                      <span className="font-medium">Failure Reason:</span>{" "}
                      {scorecardFailureReason ||
                        "Audit did not complete. Verify GEMINI_API_KEY, R2 storage configuration, and PDF readability, or retry the audit."}
                    </p>
                  </div>
                )}

                {activeScorecard.scorecard && (
                  <div className="grid grid-cols-2 gap-2.5 text-xs">
                    {activeScorecard.scorecard.autoRenewalNoticeDays !== undefined &&
                      activeScorecard.scorecard.autoRenewalNoticeDays !== null && (
                        <div
                          className="rounded-lg border p-3"
                          style={{
                            backgroundColor: "var(--ps-surface-subtle)",
                            borderColor: "var(--ps-border)",
                          }}
                        >
                          <span style={{ color: "var(--ps-text-muted)" }} className="block">
                            Auto-Renewal Notice
                          </span>
                          <span className="font-mono font-semibold tabular-nums mt-0.5 block">
                            {activeScorecard.scorecard.autoRenewalNoticeDays} days
                          </span>
                        </div>
                      )}
                    {activeScorecard.scorecard.vendorLiabilityCap && (
                      <div
                        className="rounded-lg border p-3"
                        style={{
                          backgroundColor: "var(--ps-surface-subtle)",
                          borderColor: "var(--ps-border)",
                        }}
                      >
                        <span style={{ color: "var(--ps-text-muted)" }} className="block">
                          Vendor Liability Cap
                        </span>
                        <span className="font-semibold mt-0.5 block">
                          {activeScorecard.scorecard.vendorLiabilityCap}
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {activeScorecard.scorecard?.auditorSummary && (
                  <p className="text-xs leading-relaxed" style={{ color: "var(--ps-text-muted)" }}>
                    {activeScorecard.scorecard.auditorSummary}
                  </p>
                )}

                {flaggedClauses.length > 0 && (
                  <div>
                    <p className="text-xs font-semibold mb-1.5">Flagged Clauses</p>
                    <ul
                      className="list-disc pl-5 space-y-1 text-xs"
                      style={{ color: "var(--ps-text-muted)" }}
                    >
                      {flaggedClauses.map((clause: string, idx: number) => (
                        <li key={idx}>{clause}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>

          <div
            className="px-6 py-3.5 border-t flex justify-end"
            style={{
              backgroundColor: "var(--ps-surface-subtle)",
              borderColor: "var(--ps-border)",
            }}
          >
            <button
              type="button"
              onClick={() => setScorecardOpen(false)}
              className="rounded-lg text-white text-xs font-semibold px-4 py-2 transition-colors cursor-pointer"
              style={{ backgroundColor: "var(--ps-accent)" }}
            >
              Close
            </button>
          </div>
        </div>
      </div>
    )}
  </div>
</AppLayout>
);
}