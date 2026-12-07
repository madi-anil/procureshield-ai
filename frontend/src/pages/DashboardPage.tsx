import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import {
ShieldCheck,
LogOut,
Loader2,
AlertCircle,
Building2,
PackageSearch,
BookmarkCheck,
ShoppingCart,
FileSpreadsheet,
SlidersHorizontal,
Bell,
ArrowUpRight,
Activity,
Zap,
Sun,
Moon,
} from "lucide-react";
import { apiClient } from "../api/apiClient";
import { useAuth } from "../context/AuthContext";

type ThemeMode = "light" | "dark";
type AccentColor = "cobalt" | "indigo" | "emerald" | "teal" | "amber" | "rose";

const ACCENT_SWATCHES: { id: AccentColor; label: string; color: string }[] = [
{ id: "cobalt", label: "Cobalt", color: "#2563eb" },
{ id: "indigo", label: "Indigo", color: "#4f46e5" },
{ id: "emerald", label: "Emerald", color: "#059669" },
{ id: "teal", label: "Teal", color: "#0d9488" },
{ id: "amber", label: "Amber", color: "#d97706" },
{ id: "rose", label: "Rose", color: "#e11d48" },
];

const VALID_ACCENTS: AccentColor[] = [
"cobalt",
"indigo",
"emerald",
"teal",
"amber",
"rose",
];

interface DepartmentBudgetSnapshot {
id: number;
name: string;
costCenterCode: string;
annualBudget: number;
remainingBudget: number;
reservedBudget: number;
spentBudget: number;
}

interface UserBudgetResponse {
userId: number;
email: string;
fullName: string;
role: string;
department: DepartmentBudgetSnapshot | null;
}

interface PageResponse<T> {
content: T[];
totalElements: number;
}

interface OrderSummaryItem {
poId?: number;
poNumber?: string;
status?: string;
}

interface CartSummaryResponse {
itemCount?: number;
totalEstimatedCost?: number;
}

interface NotificationAlertItem {
notificationId?: number;
id?: number;
title?: string;
message?: string;
notificationType?: string;
isRead?: boolean;
}

interface GatewaySummary {
monthlySpendUsd: number;
totalMonthlyCapUsd: number;
vendorSlaUptimePct: number;
activeAlertsCount: number;
}

interface BurstSimulationResponse {
status?: string;
productId?: number;
productName?: string;
eventsRecorded?: number;
message?: string;
}

interface ApiErrorPayload {
message?: string;
}

function BudgetMetricsGrid({ dept }: { dept: DepartmentBudgetSnapshot }) {
return (
<div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-2 items-stretch">
  <div
    className="rounded-lg p-4 border flex flex-col justify-between gap-1 transition-colors"
    style={{
      backgroundColor: "var(--ps-surface-subtle)",
      borderColor: "var(--ps-border)",
      color: "var(--ps-text)",
    }}
  >
    <p className="text-xs font-semibold" style={{ color: "var(--ps-text-muted)" }}>
      Annual Budget
    </p>
    <p className="font-mono text-lg font-bold tabular-nums mt-1">
      ${dept.annualBudget.toLocaleString()}
    </p>
  </div>
  <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/45 p-4 border border-emerald-200 dark:border-emerald-800/70 flex flex-col justify-between gap-1 transition-colors">
    <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-200">
      Remaining
    </p>
    <p className="font-mono text-lg font-bold tabular-nums text-emerald-900 dark:text-emerald-100 mt-1">
      ${dept.remainingBudget.toLocaleString()}
    </p>
  </div>
  <div className="rounded-lg bg-amber-50 dark:bg-amber-950/45 p-4 border border-amber-200 dark:border-amber-800/70 flex flex-col justify-between gap-1 transition-colors">
    <p className="text-xs font-semibold text-amber-800 dark:text-amber-200">
      Reserved
    </p>
    <p className="font-mono text-lg font-bold tabular-nums text-amber-900 dark:text-amber-100 mt-1">
      ${dept.reservedBudget.toLocaleString()}
    </p>
  </div>
  <div
    className="rounded-lg p-4 border flex flex-col justify-between gap-1 transition-colors"
    style={{
      backgroundColor: "var(--ps-surface-subtle)",
      borderColor: "var(--ps-border)",
      color: "var(--ps-text)",
    }}
  >
    <p className="text-xs font-semibold" style={{ color: "var(--ps-text-muted)" }}>
      Spent
    </p>
    <p className="font-mono text-lg font-bold tabular-nums mt-1">
      ${dept.spentBudget.toLocaleString()}
    </p>
  </div>
</div>
);
}

export function DashboardPage() {
const { user, logout } = useAuth();
const navigate = useNavigate();

const [themeMode, setThemeMode] = useState<ThemeMode>(() => {
const saved = window.localStorage.getItem("ps-theme-mode");
return saved === "dark" ? "dark" : "light";
});

const [accentColor, setAccentColor] = useState<AccentColor>(() => {
const saved = window.localStorage.getItem("ps-accent-color") as AccentColor | null;
return saved && VALID_ACCENTS.includes(saved) ? saved : "cobalt";
});

useEffect(() => {
const root = document.documentElement;
if (themeMode === "dark") {
  root.classList.add("dark");
} else {
  root.classList.remove("dark");
}
root.setAttribute("data-accent", accentColor);
window.localStorage.setItem("ps-theme-mode", themeMode);
window.localStorage.setItem("ps-accent-color", accentColor);
}, [themeMode, accentColor]);

const [budgetData, setBudgetData] = useState<UserBudgetResponse | null>(null);
const [allDepartments, setAllDepartments] = useState<DepartmentBudgetSnapshot[]>([]);
const [departmentsError, setDepartmentsError] = useState<string | null>(null);
const [loading, setLoading] = useState(true);
const [error, setError] = useState<string | null>(null);

const [catalogCount, setCatalogCount] = useState<number | null>(null);
const [shortlistCount, setShortlistCount] = useState<number | null>(null);
const [cartSummary, setCartSummary] = useState<{
itemCount: number;
totalEstimatedCost: number;
} | null>(null);
const [ordersSummary, setOrdersSummary] = useState<{
totalElements: number;
recentStatuses: string[];
} | null>(null);
const [unreadNotifications, setUnreadNotifications] = useState<NotificationAlertItem[]>([]);

const [gatewaySummary, setGatewaySummary] = useState<GatewaySummary | null>(null);
const [simulatingBurst, setSimulatingBurst] = useState(false);
const [burstFeedback, setBurstFeedback] = useState<string | null>(null);

const activeRole = budgetData?.role ?? user?.role ?? "";
const isAuditor = activeRole === "ROLE_AUDITOR";
const isAdmin = activeRole === "ROLE_PROCUREMENT_ADMIN";
const canViewAllDepartments = isAdmin || isAuditor;
const canViewRuntimeNoc = isAdmin || isAuditor;

async function fetchGatewaySummary(isActiveCheck?: () => boolean) {
try {
  const gwRes = await apiClient.get<GatewaySummary>("/gateway/summary");
  if (isActiveCheck && !isActiveCheck()) return;
  if (gwRes.data) {
    setGatewaySummary({
      monthlySpendUsd: Number(gwRes.data.monthlySpendUsd ?? 0),
      totalMonthlyCapUsd: Number(gwRes.data.totalMonthlyCapUsd ?? 0),
      vendorSlaUptimePct: Number(gwRes.data.vendorSlaUptimePct ?? 100),
      activeAlertsCount: Number(gwRes.data.activeAlertsCount ?? 0),
    });
  }
} catch {
  if (isActiveCheck && !isActiveCheck()) return;
  setGatewaySummary(null);
}
}

useEffect(() => {
let active = true;

async function loadDashboard() {
  setLoading(true);
  setError(null);
  setDepartmentsError(null);

  let resolvedRole = user?.role ?? "";

  try {
    const meRes = await apiClient.get<UserBudgetResponse>("/users/me/budget");
    if (!active) return;
    setBudgetData(meRes.data);
    resolvedRole = meRes.data.role || resolvedRole;
  } catch (err) {
    if (!active) return;
    if (axios.isAxiosError<ApiErrorPayload>(err)) {
      setError(
        err.response?.data?.message ||
          "Could not load your budget snapshot. Make sure the backend is running."
      );
    } else {
      setError("Something unexpected went wrong while loading dashboard data.");
    }
  } finally {
    if (active) {
      setLoading(false);
    }
  }

  if (!active) return;

  const roleIsAuditor = resolvedRole === "ROLE_AUDITOR";
  const roleCanViewAllDepts =
    resolvedRole === "ROLE_PROCUREMENT_ADMIN" || roleIsAuditor;
  const roleCanViewNoc =
    resolvedRole === "ROLE_PROCUREMENT_ADMIN" || roleIsAuditor;

  void apiClient
    .get<PageResponse<unknown>>("/products", { params: { page: 0, size: 1 } })
    .then((res) => {
      if (active && typeof res.data?.totalElements === "number") {
        setCatalogCount(res.data.totalElements);
      }
    })
    .catch(() => {
      if (active) setCatalogCount(null);
    });

  void apiClient
    .get<PageResponse<OrderSummaryItem>>("/orders", { params: { page: 0, size: 5 } })
    .then((res) => {
      if (!active) return;
      const statuses = Array.isArray(res.data?.content)
        ? res.data.content
            .map((o) => o.status)
            .filter((s): s is string => Boolean(s))
        : [];
      setOrdersSummary({
        totalElements:
          typeof res.data?.totalElements === "number"
            ? res.data.totalElements
            : statuses.length,
        recentStatuses: statuses,
      });
    })
    .catch(() => {
      if (active) setOrdersSummary(null);
    });

  void apiClient
    .get<NotificationAlertItem[]>("/notifications", { params: { unreadOnly: true } })
    .then((res) => {
      if (active) {
        setUnreadNotifications(Array.isArray(res.data) ? res.data : []);
      }
    })
    .catch(() => {
      if (active) setUnreadNotifications([]);
    });

  if (!roleIsAuditor) {
    void apiClient
      .get<unknown[]>("/wishlist")
      .then((res) => {
        if (active && Array.isArray(res.data)) {
          setShortlistCount(res.data.length);
        }
      })
      .catch(() => {
        if (active) setShortlistCount(null);
      });

    void apiClient
      .get<CartSummaryResponse>("/cart")
      .then((res) => {
        if (active && res.data) {
          setCartSummary({
            itemCount: Number(res.data.itemCount ?? 0),
            totalEstimatedCost: Number(res.data.totalEstimatedCost ?? 0),
          });
        }
      })
      .catch(() => {
        if (active) setCartSummary(null);
      });
  } else {
    setShortlistCount(null);
    setCartSummary(null);
  }

  if (roleCanViewNoc) {
    await fetchGatewaySummary(() => active);
  } else if (active) {
    setGatewaySummary(null);
  }

  if (roleCanViewAllDepts) {
    try {
      const deptRes = await apiClient.get<DepartmentBudgetSnapshot[]>("/departments");
      if (active) {
        setAllDepartments(Array.isArray(deptRes.data) ? deptRes.data : []);
      }
    } catch (deptErr) {
      if (!active) return;
      if (axios.isAxiosError<ApiErrorPayload>(deptErr)) {
        setDepartmentsError(
          deptErr.response?.data?.message ||
            "Could not load all department cost centers."
        );
      } else {
        setDepartmentsError("Could not load all department cost centers.");
      }
    }
  } else if (active) {
    setAllDepartments([]);
  }
}

loadDashboard();
return () => {
  active = false;
};
}, [user?.role]);

async function handleSimulateGatewayBurst() {
setSimulatingBurst(true);
setBurstFeedback(null);
try {
  const res = await apiClient.post<BurstSimulationResponse>("/gateway/simulate-burst");
  const label = res.data?.productName ?? "active product";
  const count = res.data?.eventsRecorded ?? 2;
  setBurstFeedback(`Simulated gateway burst on ${label} (${count} events recorded).`);
  await fetchGatewaySummary();
} catch (err) {
  if (axios.isAxiosError<ApiErrorPayload>(err)) {
    setBurstFeedback(err.response?.data?.message || "Failed to simulate gateway burst.");
  } else {
    setBurstFeedback("Failed to simulate gateway burst.");
  }
} finally {
  setSimulatingBurst(false);
}
}

function handleLogout() {
logout();
navigate("/login", { replace: true });
}

const slaAlertCount = unreadNotifications.filter(
(n) => n.notificationType !== "PO_STATUS_CHANGE"
).length;
const poUpdateCount = unreadNotifications.filter(
(n) => n.notificationType === "PO_STATUS_CHANGE"
).length;
const totalUnread = unreadNotifications.length;

const isUrgentAlert = slaAlertCount > 0;
const hasUnreadPo = !isUrgentAlert && totalUnread > 0;

const notificationDescription = isUrgentAlert
? `${slaAlertCount} compliance/SLA renewal alert${
    slaAlertCount === 1 ? "" : "s"
  } pending${
    poUpdateCount > 0
      ? ` plus ${poUpdateCount} PO update${poUpdateCount === 1 ? "" : "s"}`
      : ""
  } — action required by the responsible role.`
: hasUnreadPo
  ? `${totalUnread} unread purchase order notification${
      totalUnread === 1 ? "" : "s"
    } waiting for your review.`
  : "No unread notifications or compliance alerts at the moment.";

const notificationStatusLabel = isUrgentAlert
? "Urgent SLA / Compliance Alert"
: hasUnreadPo
  ? "Pending PO Notifications"
  : "All Caught Up";

const primaryDept = budgetData?.department ?? null;
const headroomPct =
primaryDept && primaryDept.annualBudget > 0
  ? Math.max(
      0,
      Math.min(
        100,
        Math.round((primaryDept.remainingBudget / primaryDept.annualBudget) * 100)
      )
    )
  : null;

const moduleCards = [
{
  key: "catalog",
  title: "SaaS Catalog",
  path: "/catalog",
  icon: PackageSearch,
  metricLabel: catalogCount !== null ? `${catalogCount} catalog items` : "Browse catalog",
  subMetric: "AI risk scorecards & SLA status",
  visible: true,
},
{
  key: "shortlist",
  title: "Vendor Shortlist",
  path: "/shortlist",
  icon: BookmarkCheck,
  metricLabel:
    shortlistCount !== null
      ? `${shortlistCount} shortlisted`
      : "Saved comparisons",
  subMetric: "Side-by-side vendor evaluation",
  visible: !isAuditor,
},
{
  key: "cart",
  title: "Requisition Cart",
  path: "/cart",
  icon: ShoppingCart,
  metricLabel:
    cartSummary !== null
      ? `${cartSummary.itemCount} item${cartSummary.itemCount === 1 ? "" : "s"}`
      : "Active requisition",
  subMetric:
    cartSummary !== null
      ? `Est. $${cartSummary.totalEstimatedCost.toLocaleString()}`
      : "Seat builder & risk check",
  visible: !isAuditor,
},
{
  key: "orders",
  title: "Purchase Orders",
  path: "/orders",
  icon: FileSpreadsheet,
  metricLabel:
    ordersSummary !== null
      ? `${ordersSummary.totalElements} order${
          ordersSummary.totalElements === 1 ? "" : "s"
        }`
      : "Track & approve POs",
  subMetric:
    ordersSummary && ordersSummary.recentStatuses.length > 0
      ? `Latest: ${ordersSummary.recentStatuses[0]}`
      : "Approvals, issuance & settlement",
  visible: true,
},
{
  key: "admin",
  title: "Admin Console",
  path: "/admin",
  icon: SlidersHorizontal,
  metricLabel: "Budgets & Users",
  subMetric: "Cost centers & role assignment",
  visible: isAdmin,
},
].filter((card) => card.visible);

return (
<div
  className="min-h-screen transition-colors"
  style={{ backgroundColor: "var(--ps-bg)", color: "var(--ps-text)" }}
>
  <header
    className="border-b px-6 py-4 flex items-center justify-between gap-4 transition-colors"
    style={{
      backgroundColor: "var(--ps-surface)",
      borderColor: "var(--ps-border)",
      color: "var(--ps-text)",
    }}
  >
    <div className="flex items-center gap-3 min-w-0">
      <div
        className="h-9 w-9 rounded-lg text-white flex items-center justify-center shrink-0"
        style={{ backgroundColor: "var(--ps-accent)" }}
      >
        <ShieldCheck className="h-5 w-5" />
      </div>
      <div className="min-w-0">
        <h1 className="text-base font-bold tracking-tight truncate">
          ProcureShield AI
        </h1>
        <p className="text-xs truncate" style={{ color: "var(--ps-text-muted)" }}>
          {user?.fullName ?? budgetData?.fullName ?? "User"} · {activeRole}
        </p>
      </div>
    </div>

    <div className="flex items-center gap-2 sm:gap-3 shrink-0">
      <div
        className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border"
        style={{
          backgroundColor: "var(--ps-surface-subtle)",
          borderColor: "var(--ps-border)",
        }}
        aria-label="Accent color selector"
      >
        {ACCENT_SWATCHES.map((swatch) => {
          const active = accentColor === swatch.id;
          return (
            <button
              key={swatch.id}
              type="button"
              title={swatch.label}
              aria-label={`Select ${swatch.label} accent`}
              onClick={() => setAccentColor(swatch.id)}
              className={`h-4 w-4 rounded-full transition-transform cursor-pointer ${
                active
                  ? "scale-125 ring-2 ring-offset-1 ring-slate-500"
                  : "opacity-85 hover:opacity-100"
              }`}
              style={{ backgroundColor: swatch.color }}
            />
          );
        })}
      </div>

      <button
        type="button"
        onClick={() => setThemeMode((prev) => (prev === "dark" ? "light" : "dark"))}
        aria-label="Toggle light or dark theme"
        title={themeMode === "dark" ? "Switch to Light mode" : "Switch to Dark mode"}
        className="ps-hover-surface inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
        style={{
          backgroundColor: "var(--ps-surface)",
          borderColor: "var(--ps-border)",
          color: "var(--ps-text)",
        }}
      >
        {themeMode === "dark" ? (
          <>
            <Sun className="h-4 w-4 text-amber-400" />
            <span className="hidden md:inline">Light</span>
          </>
        ) : (
          <>
            <Moon className="h-4 w-4 text-slate-700" />
            <span className="hidden md:inline">Dark</span>
          </>
        )}
      </button>

      <button
        type="button"
        onClick={handleLogout}
        className="ps-hover-surface inline-flex items-center gap-2 rounded-lg border text-sm font-medium px-3.5 py-2 transition-colors cursor-pointer shrink-0 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2"
        style={{
          backgroundColor: "var(--ps-surface)",
          borderColor: "var(--ps-border)",
          color: "var(--ps-text)",
        }}
      >
        <LogOut className="h-4 w-4" />
        <span>Sign Out</span>
      </button>
    </div>
  </header>

  <main className="max-w-6xl mx-auto p-6 space-y-6">
    <section
      aria-live="polite"
      className={`rounded-xl border p-6 transition-colors ${
        isUrgentAlert
          ? "bg-red-50 dark:bg-red-950/45 border-red-200 dark:border-red-800/70 text-red-950 dark:text-red-100"
          : ""
      }`}
      style={
        !isUrgentAlert
          ? {
              backgroundColor: hasUnreadPo ? "var(--ps-accent-soft)" : "var(--ps-surface)",
              borderColor: hasUnreadPo ? "var(--ps-accent)" : "var(--ps-border)",
              color: "var(--ps-text)",
            }
          : undefined
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <Bell
            className={`h-5 w-5 mt-0.5 shrink-0 ${
              isUrgentAlert ? "text-red-600 dark:text-red-400" : ""
            }`}
            style={!isUrgentAlert ? { color: "var(--ps-accent-text)" } : undefined}
          />
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold">
                Notifications &amp; Compliance Alerts
              </span>
              <span
                className={`font-mono text-xs font-semibold tabular-nums px-2.5 py-0.5 rounded-full ${
                  isUrgentAlert
                    ? "bg-red-600 text-white border border-red-700"
                    : "border"
                }`}
                style={
                  !isUrgentAlert
                    ? {
                        backgroundColor: hasUnreadPo
                          ? "var(--ps-accent)"
                          : "var(--ps-surface-subtle)",
                        borderColor: hasUnreadPo
                          ? "var(--ps-accent)"
                          : "var(--ps-border)",
                        color: hasUnreadPo ? "#ffffff" : "var(--ps-text)",
                      }
                    : undefined
                }
              >
                {totalUnread} unread
              </span>
              <span className="text-xs font-medium opacity-85">
                · {notificationStatusLabel}
              </span>
            </div>
            <p className="text-xs opacity-90">{notificationDescription}</p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => navigate("/notifications")}
          className={`inline-flex items-center gap-1.5 rounded-lg text-xs font-semibold px-4 py-2 transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 ${
            isUrgentAlert
              ? "bg-red-600 hover:bg-red-700 text-white"
              : hasUnreadPo
                ? "ps-accent-btn"
                : "ps-hover-surface border"
          }`}
          style={
            !isUrgentAlert && !hasUnreadPo
              ? {
                  backgroundColor: "var(--ps-surface)",
                  borderColor: "var(--ps-border)",
                  color: "var(--ps-text)",
                }
              : undefined
          }
        >
          <span>Open Notifications</span>
          <ArrowUpRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </section>

    {canViewRuntimeNoc && (
      <section
        className="rounded-xl border p-6 space-y-4 transition-colors"
        style={{
          backgroundColor: "var(--ps-surface)",
          borderColor: "var(--ps-border)",
          color: "var(--ps-text)",
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Activity
              className="h-5 w-5 shrink-0"
              style={{ color: "var(--ps-accent-text)" }}
            />
            <div>
              <h2 className="text-sm font-semibold">
                Runtime Governance &amp; NOC
              </h2>
              <p className="text-xs" style={{ color: "var(--ps-text-muted)" }}>
                Monthly AI spend vs. cap, 24h vendor SLA uptime, and active policy/breach alerts
              </p>
            </div>
          </div>

          {isAdmin && (
            <button
              type="button"
              onClick={handleSimulateGatewayBurst}
              disabled={simulatingBurst}
              className="ps-accent-btn inline-flex items-center gap-1.5 rounded-lg disabled:opacity-50 text-xs font-semibold px-4 py-2 transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2"
            >
              {simulatingBurst ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Zap className="h-3.5 w-3.5" />
              )}
              <span>{simulatingBurst ? "Simulating Burst..." : "Simulate Gateway Burst"}</span>
            </button>
          )}
        </div>

        {burstFeedback && (
          <div
            className="rounded-lg border px-4 py-2.5 text-xs font-medium"
            style={{
              backgroundColor: "var(--ps-accent-soft)",
              borderColor: "var(--ps-accent)",
              color: "var(--ps-accent-text)",
            }}
          >
            {burstFeedback}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-stretch">
          <div
            className="rounded-lg p-4 border flex flex-col justify-between gap-1"
            style={{
              backgroundColor: "var(--ps-surface-subtle)",
              borderColor: "var(--ps-border)",
              color: "var(--ps-text)",
            }}
          >
            <p className="text-xs font-semibold" style={{ color: "var(--ps-text-muted)" }}>
              Monthly AI Spend vs. Cap
            </p>
            <p className="font-mono text-lg font-bold tabular-nums mt-1">
              ${(gatewaySummary?.monthlySpendUsd ?? 0).toLocaleString(undefined, {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}
              <span
                className="font-sans text-xs font-normal"
                style={{ color: "var(--ps-text-muted)" }}
              >
                {" "}
                / ${(gatewaySummary?.totalMonthlyCapUsd ?? 0).toLocaleString(undefined, {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </span>
            </p>
          </div>

          <div
            className="rounded-lg p-4 border flex flex-col justify-between gap-1"
            style={{
              backgroundColor: "var(--ps-surface-subtle)",
              borderColor: "var(--ps-border)",
              color: "var(--ps-text)",
            }}
          >
            <p className="text-xs font-semibold" style={{ color: "var(--ps-text-muted)" }}>
              Vendor SLA Uptime (24h)
            </p>
            <p className="font-mono text-lg font-bold tabular-nums mt-1">
              {(gatewaySummary?.vendorSlaUptimePct ?? 100).toFixed(2)}%
            </p>
          </div>

          <div
            className="rounded-lg p-4 border flex flex-col justify-between gap-1"
            style={{
              backgroundColor: "var(--ps-surface-subtle)",
              borderColor: "var(--ps-border)",
              color: "var(--ps-text)",
            }}
          >
            <p className="text-xs font-semibold" style={{ color: "var(--ps-text-muted)" }}>
              Shadow AI &amp; Breach Alerts
            </p>
            <p className="font-mono text-lg font-bold tabular-nums mt-1">
              {gatewaySummary?.activeAlertsCount ?? 0}
            </p>
          </div>
        </div>
      </section>
    )}

    <section className="space-y-3">
      <h3
        className="text-xs font-semibold uppercase tracking-wider"
        style={{ color: "var(--ps-text-muted)" }}
      >
        Workspace Modules
      </h3>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 items-stretch">
        {moduleCards.map((card) => {
          const IconComponent = card.icon;
          return (
            <button
              key={card.key}
              type="button"
              onClick={() => navigate(card.path)}
              className="ps-hover-surface text-left rounded-xl border p-6 transition-colors cursor-pointer group flex flex-col justify-between gap-4 focus-visible:outline-none focus-visible:ring-2"
              style={{
                backgroundColor: "var(--ps-surface)",
                borderColor: "var(--ps-border)",
                color: "var(--ps-text)",
              }}
            >
              <div className="flex items-start justify-between gap-2">
                <div
                  className="h-10 w-10 rounded-lg border flex items-center justify-center"
                  style={{
                    backgroundColor: "var(--ps-accent-soft)",
                    borderColor: "var(--ps-border)",
                    color: "var(--ps-accent-text)",
                  }}
                >
                  <IconComponent className="h-5 w-5" />
                </div>
                <ArrowUpRight
                  className="h-4 w-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                  style={{ color: "var(--ps-text-muted)" }}
                />
              </div>

              <div className="space-y-1">
                <p className="text-sm font-semibold">{card.title}</p>
                <p
                  className="font-mono text-base font-bold tabular-nums"
                  style={{ color: "var(--ps-accent-text)" }}
                >
                  {card.metricLabel}
                </p>
                <p className="text-xs" style={{ color: "var(--ps-text-muted)" }}>
                  {card.subMetric}
                </p>
              </div>
            </button>
          );
        })}
      </div>
    </section>

    {loading && (
      <div
        className="rounded-xl border p-8 flex items-center justify-center gap-2"
        style={{
          backgroundColor: "var(--ps-surface)",
          borderColor: "var(--ps-border)",
          color: "var(--ps-text-muted)",
        }}
      >
        <Loader2 className="h-5 w-5 animate-spin" style={{ color: "var(--ps-accent-text)" }} />
        <span>Loading your department budget...</span>
      </div>
    )}

    {!loading && error && (
      <div
        role="alert"
        className="rounded-xl border border-red-200 dark:border-red-800/70 bg-red-50 dark:bg-red-950/45 p-4 flex items-start gap-2.5 text-sm text-red-700 dark:text-red-200"
      >
        <AlertCircle className="h-4 w-4 mt-0.5 shrink-0 text-red-600 dark:text-red-400" />
        <span>{error}</span>
      </div>
    )}

    {!loading && !error && budgetData && (
      <>
        {!isAdmin && !isAuditor && user?.role !== "ROLE_PROCUREMENT_ADMIN" && user?.role !== "ROLE_AUDITOR" && (
<section
          className="rounded-xl border p-6 space-y-3 transition-colors"
          style={{
            backgroundColor: "var(--ps-surface)",
            borderColor: "var(--ps-border)",
            color: "var(--ps-text)",
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold">
                AI &amp; Contract Cost Governance
              </span>
              {primaryDept && (
                <span className="text-xs" style={{ color: "var(--ps-text-muted)" }}>
                  · {primaryDept.name} ({primaryDept.costCenterCode})
                </span>
              )}
            </div>
            {headroomPct !== null && (
              <span className="rounded-full border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/50 px-2.5 py-0.5 font-mono text-xs font-semibold tabular-nums text-emerald-800 dark:text-emerald-200">
                {headroomPct}% budget remaining
              </span>
            )}
          </div>
          <p className="text-xs" style={{ color: "var(--ps-text-muted)" }}>
            Monitor departmental spend caps, consumer/trial tier exposure, and 30-day contract renewal windows before checkout.
          </p>
          {primaryDept && <BudgetMetricsGrid dept={primaryDept} />}
        </section>
)}

        {canViewAllDepartments && (
          <section
            className="rounded-xl border p-6 space-y-4 transition-colors"
            style={{
              backgroundColor: "var(--ps-surface)",
              borderColor: "var(--ps-border)",
              color: "var(--ps-text)",
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold text-sm">
                <Building2 className="h-5 w-5" style={{ color: "var(--ps-accent-text)" }} />
                <span>All Department Cost Centers</span>
              </div>
              <span
                className="rounded-full border px-2.5 py-0.5 text-xs font-medium"
                style={{
                  backgroundColor: "var(--ps-surface-subtle)",
                  borderColor: "var(--ps-border)",
                  color: "var(--ps-text-muted)",
                }}
              >
                {activeRole}
              </span>
            </div>

            {departmentsError ? (
              <div
                role="alert"
                className="rounded-lg border border-amber-200 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/45 p-3 text-xs text-amber-900 dark:text-amber-100"
              >
                {departmentsError}
              </div>
            ) : allDepartments.length === 0 ? (
              <p className="text-sm" style={{ color: "var(--ps-text-muted)" }}>
                No departments found.
              </p>
            ) : (
              <div className="space-y-4">
                {allDepartments.map((dept) => (
                  <div
                    key={dept.id}
                    className="rounded-lg border p-4 space-y-2"
                    style={{
                      backgroundColor: "var(--ps-surface-subtle)",
                      borderColor: "var(--ps-border)",
                      color: "var(--ps-text)",
                    }}
                  >
                    <div className="flex items-center justify-between text-sm font-semibold">
                      <span>
                        {dept.name} ({dept.costCenterCode})
                      </span>
                      <span
                        className="font-mono text-xs font-normal tabular-nums"
                        style={{ color: "var(--ps-text-muted)" }}
                      >
                        Dept #{dept.id}
                      </span>
                    </div>
                    <BudgetMetricsGrid dept={dept} />
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </>
    )}
  </main>
</div>
);
}