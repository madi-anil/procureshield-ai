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
} from "lucide-react";
import { apiClient } from "../api/apiClient";
import { useAuth } from "../context/AuthContext";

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

interface ApiErrorPayload {
  message?: string;
}

function BudgetMetricsGrid({ dept }: { dept: DepartmentBudgetSnapshot }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-2">
      <div className="rounded-lg bg-slate-50 p-3.5 border border-slate-100">
        <p className="text-xs text-slate-500">Annual Budget</p>
        <p className="text-lg font-bold text-slate-900 mt-1">
          ${dept.annualBudget.toLocaleString()}
        </p>
      </div>
      <div className="rounded-lg bg-emerald-50 p-3.5 border border-emerald-100">
        <p className="text-xs text-emerald-700">Remaining</p>
        <p className="text-lg font-bold text-emerald-800 mt-1">
          ${dept.remainingBudget.toLocaleString()}
        </p>
      </div>
      <div className="rounded-lg bg-amber-50 p-3.5 border border-amber-100">
        <p className="text-xs text-amber-700">Reserved</p>
        <p className="text-lg font-bold text-amber-800 mt-1">
          ${dept.reservedBudget.toLocaleString()}
        </p>
      </div>
      <div className="rounded-lg bg-slate-50 p-3.5 border border-slate-100">
        <p className="text-xs text-slate-500">Spent</p>
        <p className="text-lg font-bold text-slate-900 mt-1">
          ${dept.spentBudget.toLocaleString()}
        </p>
      </div>
    </div>
  );
}

export function DashboardPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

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

  const activeRole = budgetData?.role ?? user?.role ?? "";
  const isAuditor = activeRole === "ROLE_AUDITOR";
  const isAdmin = activeRole === "ROLE_PROCUREMENT_ADMIN";
  const canViewAllDepartments = isAdmin || isAuditor;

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

  const notificationTheme =
    slaAlertCount > 0
      ? {
          container: "bg-red-50 border-red-300 text-red-900",
          badge: "bg-red-600 text-white",
          icon: "text-red-600",
          button: "bg-red-600 hover:bg-red-700 text-white",
          statusLabel: "Urgent SLA / Compliance Alert",
          description: `${slaAlertCount} compliance/SLA renewal alert${
            slaAlertCount === 1 ? "" : "s"
          } pending${
            poUpdateCount > 0
              ? ` plus ${poUpdateCount} PO update${poUpdateCount === 1 ? "" : "s"}`
              : ""
          } — action required by the responsible role.`,
        }
      : totalUnread > 0
        ? {
            container: "bg-blue-50 border-blue-300 text-blue-900",
            badge: "bg-blue-600 text-white",
            icon: "text-blue-600",
            button: "bg-blue-600 hover:bg-blue-700 text-white",
            statusLabel: "Pending PO Notifications",
            description: `${totalUnread} unread purchase order notification${
              totalUnread === 1 ? "" : "s"
            } waiting for your review.`,
          }
        : {
            container: "bg-white border-slate-200 text-slate-800",
            badge: "bg-slate-100 text-slate-700",
            icon: "text-slate-500",
            button:
              "border border-slate-300 bg-white hover:bg-slate-50 text-slate-700",
            statusLabel: "All Caught Up",
            description: "No unread notifications or compliance alerts at the moment.",
          };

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
    <div className="min-h-screen bg-slate-50">
      <header className="bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-lg bg-blue-600 text-white flex items-center justify-center">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-bold text-slate-900">ProcureShield AI</h1>
            <p className="text-xs text-slate-500">
              {user?.fullName ?? budgetData?.fullName ?? "User"} · {activeRole}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleLogout}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium px-3.5 py-2 cursor-pointer"
        >
          <LogOut className="h-4 w-4" />
          Sign Out
        </button>
      </header>

      <main className="max-w-5xl mx-auto p-6 space-y-6">
        {/* Severity-Coded Notifications & Compliance Alerts Card */}
        <section
          aria-live="polite"
          className={`rounded-xl border p-5 transition-colors ${notificationTheme.container}`}
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <Bell className={`h-5 w-5 mt-0.5 shrink-0 ${notificationTheme.icon}`} />
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold">
                    Notifications &amp; Compliance Alerts
                  </span>
                  <span
                    className={`text-xs font-semibold px-2.5 py-0.5 rounded-full ${notificationTheme.badge}`}
                  >
                    {totalUnread} unread
                  </span>
                  <span className="text-xs font-medium opacity-80">
                    · {notificationTheme.statusLabel}
                  </span>
                </div>
                <p className="text-xs opacity-90">{notificationTheme.description}</p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => navigate("/notifications")}
              className={`inline-flex items-center gap-1.5 rounded-lg text-xs font-semibold px-3.5 py-2 cursor-pointer ${notificationTheme.button}`}
            >
              <span>Open Notifications</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </section>

        {/* Role-Aware Module Navigation Boxes */}
        <section className="space-y-3">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-600">
            Workspace Modules
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {moduleCards.map((card) => {
              const IconComponent = card.icon;
              return (
                <button
                  key={card.key}
                  type="button"
                  onClick={() => navigate(card.path)}
                  className="text-left bg-white hover:bg-slate-50/80 rounded-xl border border-slate-200 hover:border-blue-300 p-5 transition-colors cursor-pointer group flex flex-col justify-between gap-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="h-10 w-10 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
                      <IconComponent className="h-5 w-5" />
                    </div>
                    <ArrowUpRight className="h-4 w-4 text-slate-400 group-hover:text-blue-600 transition-colors" />
                  </div>

                  <div className="space-y-1">
                    <p className="text-sm font-bold text-slate-900">{card.title}</p>
                    <p className="text-base font-semibold text-blue-700">
                      {card.metricLabel}
                    </p>
                    <p className="text-xs text-slate-500">{card.subMetric}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Department Cost Center Budget Banner */}
        {loading && (
          <div className="bg-white rounded-xl border border-slate-200 p-8 flex items-center justify-center gap-2 text-slate-600">
            <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
            <span>Loading your department budget...</span>
          </div>
        )}

        {!loading && error && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 p-4 flex items-start gap-2.5 text-sm text-red-700"
          >
            <AlertCircle className="h-4 w-4 mt-0.5 shrink-0 text-red-600" />
            <span>{error}</span>
          </div>
        )}

        {!loading && !error && budgetData && (
          <>
           
            {canViewAllDepartments && (
              <section className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-slate-800 font-semibold">
                    <Building2 className="h-5 w-5 text-blue-600" />
                    <span>All Department Cost Centers</span>
                  </div>
                  <span className="text-xs font-medium text-slate-500">
                    {activeRole}
                  </span>
                </div>

                {departmentsError ? (
                  <div
                    role="alert"
                    className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800"
                  >
                    {departmentsError}
                  </div>
                ) : allDepartments.length === 0 ? (
                  <p className="text-sm text-slate-500">No departments found.</p>
                ) : (
                  <div className="space-y-4">
                    {allDepartments.map((dept) => (
                      <div
                        key={dept.id}
                        className="rounded-lg border border-slate-200 p-4 space-y-2"
                      >
                        <div className="flex items-center justify-between text-sm font-semibold text-slate-900">
                          <span>
                            {dept.name} ({dept.costCenterCode})
                          </span>
                          <span className="text-xs font-normal text-slate-500">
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