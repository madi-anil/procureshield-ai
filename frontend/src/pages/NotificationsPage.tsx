import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import axios from "axios";
import {
  Bell,
  CheckCheck,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  Loader2,
  AlertCircle,
  X,
} from "lucide-react";
import { apiClient } from "../api/apiClient";
import { AppLayout } from "../components/AppLayout";
import type { NotificationItem } from "../types/notifications";

interface NotificationsListPayload {
  notifications?: NotificationItem[];
  items?: NotificationItem[];
  content?: NotificationItem[];
}

interface ApiErrorPayload {
  message?: string;
}

interface ToastMessage {
  type: "success" | "error";
  text: string;
}

function getNotificationId(item: NotificationItem): number {
  return item.notificationId ?? item.id ?? 0;
}

function getTypeBadge(notificationType?: string) {
  if (notificationType === "SLA_RENEWAL_ALERT") {
    return {
      label: "SLA Renewal Alert",
      className:
        "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/70",
      icon: Clock,
    };
  }
  return {
    label: "PO Status Update",
    className:
      "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800/70",
    icon: FileSpreadsheet,
  };
}

function extractApiMessage(err: unknown, fallback: string): string {
  if (axios.isAxiosError<ApiErrorPayload>(err)) {
    return err.response?.data?.message || fallback;
  }
  return fallback;
}

export function NotificationsPage() {
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadOnly, setUnreadOnly] = useState<boolean>(true);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [markingId, setMarkingId] = useState<number | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  async function loadNotifications(onlyUnread: boolean) {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.get<NotificationsListPayload | NotificationItem[]>(
        "/notifications",
        { params: { unreadOnly: onlyUnread } }
      );
      const list = Array.isArray(res.data)
        ? res.data
        : (res.data.notifications ?? res.data.items ?? res.data.content ?? []);
      setNotifications(list);
    } catch (err) {
      setError(extractApiMessage(err, "Could not load notifications."));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadNotifications(unreadOnly);
  }, [unreadOnly]);

  async function handleMarkAsRead(item: NotificationItem) {
    const id = getNotificationId(item);
    if (!id) return;

    setMarkingId(id);
    setToast(null);
    try {
      await apiClient.patch(`/notifications/${id}/read`);
      if (unreadOnly) {
        setNotifications((prev) => prev.filter((n) => getNotificationId(n) !== id));
      } else {
        setNotifications((prev) =>
          prev.map((n) => (getNotificationId(n) === id ? { ...n, isRead: true } : n))
        );
      }
      setToast({
        type: "success",
        text: "Notification marked as read.",
      });
    } catch (err) {
      setToast({
        type: "error",
        text: extractApiMessage(err, "Could not mark notification as read."),
      });
    } finally {
      setMarkingId(null);
    }
  }

  return (
    <AppLayout>
      <div className="space-y-6" style={{ color: "var(--ps-text)" }}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Notifications &amp; Alerts</h1>
            <p className="text-sm mt-0.5" style={{ color: "var(--ps-text-muted)" }}>
              Review Purchase Order status changes and upcoming SLA auto-renewal windows.
            </p>
          </div>

          <div
            className="inline-flex rounded-lg border p-1 self-start shrink-0"
            style={{
              backgroundColor: "var(--ps-surface-subtle)",
              borderColor: "var(--ps-border)",
            }}
          >
            <button
              type="button"
              onClick={() => setUnreadOnly(true)}
              className="px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
              style={
                unreadOnly
                  ? {
                      backgroundColor: "var(--ps-surface)",
                      color: "var(--ps-text)",
                    }
                  : { color: "var(--ps-text-muted)" }
              }
            >
              Unread Only
            </button>
            <button
              type="button"
              onClick={() => setUnreadOnly(false)}
              className="px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
              style={
                !unreadOnly
                  ? {
                      backgroundColor: "var(--ps-surface)",
                      color: "var(--ps-text)",
                    }
                  : { color: "var(--ps-text-muted)" }
              }
            >
              All Alerts
            </button>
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
            <span>Loading notifications...</span>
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

        {!loading && !error && notifications.length === 0 && (
          <div
            className="rounded-xl border p-12 text-center space-y-2"
            style={{
              backgroundColor: "var(--ps-surface)",
              borderColor: "var(--ps-border)",
            }}
          >
            <Bell className="h-8 w-8 mx-auto" style={{ color: "var(--ps-text-muted)" }} />
            <p className="text-sm font-semibold">
              {unreadOnly ? "No unread notifications" : "No notifications found"}
            </p>
            <p className="text-xs max-w-md mx-auto" style={{ color: "var(--ps-text-muted)" }}>
              Purchase Order approvals and contract renewal warnings will appear here.
            </p>
          </div>
        )}

        {!loading && !error && notifications.length > 0 && (
          <div
            className="rounded-xl border divide-y overflow-hidden transition-colors"
            style={{
              backgroundColor: "var(--ps-surface)",
              borderColor: "var(--ps-border)",
            }}
          >
            {notifications.map((item) => {
              const id = getNotificationId(item);
              const badge = getTypeBadge(item.notificationType);
              const BadgeIcon = badge.icon;
              const isBusy = markingId === id;

              return (
                <article
                  key={id || item.title}
                  className="p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4 transition-colors"
                  style={{
                    backgroundColor: item.isRead
                      ? "var(--ps-surface)"
                      : "var(--ps-accent-soft)",
                    borderColor: "var(--ps-border)",
                  }}
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap ${badge.className}`}
                      >
                        <BadgeIcon className="h-3 w-3 shrink-0" />
                        <span>{badge.label}</span>
                      </span>
                      {!item.isRead && (
                        <span
                          className="inline-flex rounded-full text-white text-[11px] font-semibold px-2.5 py-0.5 whitespace-nowrap"
                          style={{ backgroundColor: "var(--ps-accent)" }}
                        >
                          Unread
                        </span>
                      )}
                      {item.createdAt && (
                        <span
                          className="font-mono text-xs tabular-nums"
                          style={{ color: "var(--ps-text-muted)" }}
                        >
                          {item.createdAt}
                        </span>
                      )}
                    </div>

                    <h2 className="text-sm font-bold">{item.title}</h2>
                    <p
                      className="text-xs leading-relaxed"
                      style={{ color: "var(--ps-text-muted)" }}
                    >
                      {item.message}
                    </p>

                    {item.notificationType === "PO_STATUS_CHANGE" && (
                      <div className="pt-1">
                        <Link
                          to="/orders"
                          className="text-xs font-semibold"
                          style={{ color: "var(--ps-accent-text)" }}
                        >
                          View Purchase Orders →
                        </Link>
                      </div>
                    )}
                  </div>

                  {!item.isRead && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleMarkAsRead(item)}
                      className="inline-flex items-center gap-1.5 rounded-lg border disabled:opacity-40 text-xs font-semibold px-3.5 py-2 shrink-0 transition-colors cursor-pointer whitespace-nowrap disabled:cursor-not-allowed"
                      style={{
                        backgroundColor: "var(--ps-surface)",
                        borderColor: "var(--ps-border)",
                        color: "var(--ps-text)",
                      }}
                    >
                      {isBusy ? (
                        <Loader2
                          className="h-4 w-4 animate-spin"
                          style={{ color: "var(--ps-accent-text)" }}
                        />
                      ) : (
                        <CheckCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                      )}
                      <span>Mark as Read</span>
                    </button>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    </AppLayout>
  );
}