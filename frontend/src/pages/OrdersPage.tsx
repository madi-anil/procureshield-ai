import { useCallback, useEffect, useState } from "react";
import axios from "axios";
import {
  FileText,
  ShieldCheck,
  Calendar,
  CheckCircle2,
  XCircle,
  Send,
  CreditCard,
  Loader2,
  AlertCircle,
  X,
} from "lucide-react";
import { apiClient } from "../api/apiClient";
import { useAuth } from "../context/AuthContext";
import { AppLayout } from "../components/AppLayout";

interface ApiErrorPayload {
  message?: string;
}

interface ToastMessage {
  type: "success" | "error";
  text: string;
}

interface OrderAuditLog {
  id?: number;
  actorName: string;
  previousStatus?: string | null;
  newStatus: string;
  comments?: string | null;
  createdAt?: string;
  timestamp?: string;
}

interface OrderLineItem {
  productId: number;
  productName: string;
  seatQuantity: number;
  unitPrice: number;
  subtotal: number;
}

interface OrderRecord {
  poId: number;
  poNumber: string;
  status: "PENDING_APPROVAL" | "APPROVED" | "REJECTED" | "ISSUED" | "COMPLETED";
  totalAmount: number;
  highestAiRiskScore?: number | null;
  requiresEscalation?: boolean;
  requesterName: string;
  departmentName: string;
  justification?: string | null;
  contractEndDate?: string | null;
  auditorRecommendation?: string | null;
  auditorNotes?: string | null;
  items?: OrderLineItem[];
  auditLogs?: OrderAuditLog[];
  createdAt?: string;
}

function extractApiMessage(err: unknown, fallback: string): string {
  if (axios.isAxiosError<ApiErrorPayload>(err)) {
    return err.response?.data?.message || fallback;
  }
  return fallback;
}

function getStatusBadgeStyle(status: OrderRecord["status"]): string {
  switch (status) {
    case "COMPLETED":
      return "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/70";
    case "ISSUED":
      return "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800/70";
    case "APPROVED":
      return "bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800/70";
    case "REJECTED":
      return "bg-red-50 text-red-700 border-red-200 dark:bg-red-950/50 dark:text-red-300 dark:border-red-800/70";
    default:
      return "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/70";
  }
}

export function OrdersPage() {
  const { user } = useAuth();
  const role = user?.role;

  const isDeptHead = role === "ROLE_DEPARTMENT_HEAD";
  const isAuditor = role === "ROLE_AUDITOR";
  const isAdmin = role === "ROLE_PROCUREMENT_ADMIN";

  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [busyPoId, setBusyPoId] = useState<number | null>(null);

  const [deptJustificationDrafts, setDeptJustificationDrafts] = useState<Record<number, string>>({});
  const [deptEndDateDrafts, setDeptEndDateDrafts] = useState<Record<number, string>>({});
  const [statusCommentsDrafts, setStatusCommentsDrafts] = useState<Record<number, string>>({});

  const [auditRecDrafts, setAuditRecDrafts] = useState<
    Record<number, "RECOMMEND_APPROVE" | "RECOMMEND_REJECT">
  >({});
  const [auditNotesDrafts, setAuditNotesDrafts] = useState<Record<number, string>>({});

  const [adminEndDateDrafts, setAdminEndDateDrafts] = useState<Record<number, string>>({});

  const [selectedOrder, setSelectedOrder] = useState<OrderRecord | null>(null);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.get<OrderRecord[] | { content?: OrderRecord[] }>("/orders");
      const list = Array.isArray(res.data) ? res.data : (res.data.content ?? []);
      setOrders(list);

      setDeptJustificationDrafts((prev) => {
        const next = { ...prev };
        list.forEach((po) => {
          if (next[po.poId] === undefined) next[po.poId] = po.justification ?? "";
        });
        return next;
      });
      setDeptEndDateDrafts((prev) => {
        const next = { ...prev };
        list.forEach((po) => {
          if (next[po.poId] === undefined) next[po.poId] = po.contractEndDate ?? "";
        });
        return next;
      });
      setAdminEndDateDrafts((prev) => {
        const next = { ...prev };
        list.forEach((po) => {
          if (next[po.poId] === undefined) next[po.poId] = po.contractEndDate ?? "";
        });
        return next;
      });
      setAuditRecDrafts((prev) => {
        const next = { ...prev };
        list.forEach((po) => {
          if (next[po.poId] === undefined) {
            next[po.poId] =
              po.auditorRecommendation === "RECOMMEND_REJECT"
                ? "RECOMMEND_REJECT"
                : "RECOMMEND_APPROVE";
          }
        });
        return next;
      });
      setAuditNotesDrafts((prev) => {
        const next = { ...prev };
        list.forEach((po) => {
          if (next[po.poId] === undefined) next[po.poId] = po.auditorNotes ?? "";
        });
        return next;
      });
    } catch (err) {
      setError(extractApiMessage(err, "Could not load purchase orders."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  async function refreshSingleOrder(poId: number) {
    try {
      const detailRes = await apiClient.get<OrderRecord>(`/orders/${poId}`);
      setOrders((prev) => prev.map((o) => (o.poId === poId ? detailRes.data : o)));
      if (selectedOrder?.poId === poId) {
        setSelectedOrder(detailRes.data);
      }
    } catch {
      await loadOrders();
    }
  }

  async function handleSaveDeptTerms(po: OrderRecord) {
    setBusyPoId(po.poId);
    setToast(null);
    try {
      const payload: { justification?: string; contractEndDate?: string } = {};
      const just = deptJustificationDrafts[po.poId]?.trim();
      const endDate = deptEndDateDrafts[po.poId]?.trim();
      if (just) payload.justification = just;
      if (endDate) payload.contractEndDate = endDate;

      await apiClient.patch(`/orders/${po.poId}/contract-terms`, payload);
      await refreshSingleOrder(po.poId);
      setToast({
        type: "success",
        text: `Updated requisition terms for ${po.poNumber}.`,
      });
    } catch (err) {
      setToast({
        type: "error",
        text: extractApiMessage(err, "Failed to update contract terms."),
      });
    } finally {
      setBusyPoId(null);
    }
  }

  async function handleStatusTransition(
    po: OrderRecord,
    newStatus: "APPROVED" | "REJECTED" | "ISSUED"
  ) {
    setBusyPoId(po.poId);
    setToast(null);
    try {
      if (isDeptHead && newStatus === "APPROVED" && po.status === "PENDING_APPROVAL") {
        const payload: { justification?: string; contractEndDate?: string } = {};
        const just = deptJustificationDrafts[po.poId]?.trim();
        const endDate = deptEndDateDrafts[po.poId]?.trim();
        if (just && just !== (po.justification ?? "")) payload.justification = just;
        if (endDate && endDate !== (po.contractEndDate ?? "")) payload.contractEndDate = endDate;
        if (Object.keys(payload).length > 0) {
          await apiClient.patch(`/orders/${po.poId}/contract-terms`, payload);
        }
      }

      const comments = statusCommentsDrafts[po.poId]?.trim() || undefined;
      await apiClient.patch(`/orders/${po.poId}/status`, {
        newStatus,
        comments,
      });
      await refreshSingleOrder(po.poId);
      setToast({
        type: "success",
        text: `${po.poNumber} transitioned to ${newStatus}.`,
      });
    } catch (err) {
      setToast({
        type: "error",
        text: extractApiMessage(err, `Could not transition ${po.poNumber} to ${newStatus}.`),
      });
    } finally {
      setBusyPoId(null);
    }
  }

  async function handleSubmitAuditReview(po: OrderRecord) {
    const notes = (auditNotesDrafts[po.poId] ?? "").trim();
    if (!notes) {
      setToast({
        type: "error",
        text: "Please enter legal/compliance review notes before submitting.",
      });
      return;
    }

    setBusyPoId(po.poId);
    setToast(null);
    try {
      const recommendation = auditRecDrafts[po.poId] ?? "RECOMMEND_APPROVE";
      await apiClient.patch(`/orders/${po.poId}/audit-review`, {
        recommendation,
        notes,
      });
      await refreshSingleOrder(po.poId);
      setToast({
        type: "success",
        text: `Saved ${recommendation} on ${po.poNumber}.`,
      });
    } catch (err) {
      setToast({
        type: "error",
        text: extractApiMessage(err, "Failed to submit auditor recommendation."),
      });
    } finally {
      setBusyPoId(null);
    }
  }

  async function handleSaveAdminContractEndDate(po: OrderRecord) {
    const endDate = (adminEndDateDrafts[po.poId] ?? "").trim();
    if (!endDate) {
      setToast({
        type: "error",
        text: "Please enter a valid future contract end date.",
      });
      return;
    }

    setBusyPoId(po.poId);
    setToast(null);
    try {
      await apiClient.patch(`/orders/${po.poId}/contract-terms`, {
        contractEndDate: endDate,
      });
      await refreshSingleOrder(po.poId);
      setToast({
        type: "success",
        text: `Updated contract end date for ${po.poNumber} to ${endDate}.`,
      });
    } catch (err) {
      setToast({
        type: "error",
        text: extractApiMessage(err, "Failed to update contract end date."),
      });
    } finally {
      setBusyPoId(null);
    }
  }

  async function handleSettleInvoice(po: OrderRecord) {
    setBusyPoId(po.poId);
    setToast(null);
    try {
      await apiClient.post(`/payments/settle/${po.poId}`);
      await refreshSingleOrder(po.poId);
      setToast({
        type: "success",
        text: `Settled invoice for ${po.poNumber} (COMPLETED).`,
      });
    } catch (err) {
      setToast({
        type: "error",
        text: extractApiMessage(err, `Failed to settle invoice for ${po.poNumber}.`),
      });
    } finally {
      setBusyPoId(null);
    }
  }

  async function handleOpenDetail(po: OrderRecord) {
    setSelectedOrder(po);
    try {
      const res = await apiClient.get<OrderRecord>(`/orders/${po.poId}`);
      setSelectedOrder(res.data);
    } catch {
      // Keep summary data if detail call is unavailable
    }
  }

  return (
    <AppLayout>
      <div className="space-y-6" style={{ color: "var(--ps-text)" }}>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">
              Purchase Orders &amp; Settlement
            </h1>
            <p className="text-sm mt-0.5" style={{ color: "var(--ps-text-muted)" }}>
              Review justifications, contract dates, legal audit recommendations, and PO lifecycle steps.
            </p>
          </div>
          {role && (
            <span
              className="inline-flex items-center self-start sm:self-auto font-mono text-xs font-semibold px-3 py-1 rounded-full border whitespace-nowrap"
              style={{
                backgroundColor: "var(--ps-surface-subtle)",
                borderColor: "var(--ps-border)",
                color: "var(--ps-text-muted)",
              }}
            >
              {role}
            </span>
          )}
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
            <span>Loading purchase orders...</span>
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

        {!loading && !error && orders.length === 0 && (
          <div
            className="rounded-xl border p-12 text-center text-sm"
            style={{
              backgroundColor: "var(--ps-surface)",
              borderColor: "var(--ps-border)",
              color: "var(--ps-text-muted)",
            }}
          >
            No purchase orders found for your current role scope.
          </div>
        )}

        {!loading && !error && orders.length > 0 && (
          <div className="space-y-4">
            {orders.map((po) => {
              const isBusy = busyPoId === po.poId;
              const isClosed = po.status === "REJECTED" || po.status === "COMPLETED";
              const canAdminEditDate =
                isAdmin && (po.status === "PENDING_APPROVAL" || po.status === "APPROVED");

              return (
                <article
                  key={po.poId}
                  className="rounded-xl border p-5 sm:p-6 space-y-4 transition-colors"
                  style={{
                    backgroundColor: "var(--ps-surface)",
                    borderColor: "var(--ps-border)",
                  }}
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-mono text-base font-bold tabular-nums">
                          {po.poNumber}
                        </h2>
                        <span
                          className={`inline-flex rounded-full border px-2.5 py-0.5 font-mono text-xs font-semibold whitespace-nowrap ${getStatusBadgeStyle(
                            po.status
                          )}`}
                        >
                          {po.status}
                        </span>
                        {po.requiresEscalation && (
                          <span
                            className="inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap"
                            style={{
                              backgroundColor: "var(--ps-accent-soft)",
                              borderColor: "var(--ps-border)",
                              color: "var(--ps-accent-text)",
                            }}
                          >
                            Escalation Required
                          </span>
                        )}
                      </div>
                      <p className="text-xs" style={{ color: "var(--ps-text-muted)" }}>
                        Requester:{" "}
                        <span className="font-semibold" style={{ color: "var(--ps-text)" }}>
                          {po.requesterName}
                        </span>{" "}
                        · Department:{" "}
                        <span className="font-semibold" style={{ color: "var(--ps-text)" }}>
                          {po.departmentName}
                        </span>
                      </p>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="text-right">
                        <p className="font-mono text-base font-bold tabular-nums">
                          ${Number(po.totalAmount ?? 0).toLocaleString()}
                        </p>
                        {po.highestAiRiskScore !== null &&
                          po.highestAiRiskScore !== undefined && (
                            <p
                              className="font-mono text-xs tabular-nums"
                              style={{ color: "var(--ps-text-muted)" }}
                            >
                              Peak Risk Score: {po.highestAiRiskScore}
                            </p>
                          )}
                      </div>

                      <button
                        type="button"
                        onClick={() => void handleOpenDetail(po)}
                        className="inline-flex items-center gap-1.5 rounded-lg border text-xs font-semibold px-3.5 py-2 transition-colors cursor-pointer whitespace-nowrap"
                        style={{
                          backgroundColor: "var(--ps-surface-subtle)",
                          borderColor: "var(--ps-border)",
                          color: "var(--ps-text)",
                        }}
                      >
                        <FileText
                          className="h-3.5 w-3.5 shrink-0"
                          style={{ color: "var(--ps-accent-text)" }}
                        />
                        <span>Details &amp; Audit Log</span>
                      </button>
                    </div>
                  </div>

                  <div
                    className="grid grid-cols-1 md:grid-cols-2 gap-3.5 rounded-xl p-4 border text-xs"
                    style={{
                      backgroundColor: "var(--ps-surface-subtle)",
                      borderColor: "var(--ps-border)",
                    }}
                  >
                    <div className="space-y-1.5">
                      <p className="font-semibold">Business Justification</p>
                      <p className="leading-relaxed" style={{ color: "var(--ps-text-muted)" }}>
                        {po.justification || "No justification recorded."}
                      </p>
                      <p
                        className="pt-1 inline-flex items-center gap-1.5"
                        style={{ color: "var(--ps-text-muted)" }}
                      >
                        <Calendar className="h-3.5 w-3.5 shrink-0" />
                        <span>Contract End Date:</span>
                        <strong className="font-mono tabular-nums" style={{ color: "var(--ps-text)" }}>
                          {po.contractEndDate || "Not specified"}
                        </strong>
                      </p>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center gap-1.5">
                        <ShieldCheck
                          className="h-3.5 w-3.5 shrink-0"
                          style={{ color: "var(--ps-accent-text)" }}
                        />
                        <p className="font-semibold">Auditor Legal Recommendation</p>
                      </div>
                      {po.auditorRecommendation ? (
                        <>
                          <span
                            className={`inline-block font-mono text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
                              po.auditorRecommendation === "RECOMMEND_APPROVE"
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/70"
                                : "bg-red-50 text-red-700 border-red-200 dark:bg-red-950/50 dark:text-red-300 dark:border-red-800/70"
                            }`}
                          >
                            {po.auditorRecommendation}
                          </span>
                          <p className="leading-relaxed" style={{ color: "var(--ps-text-muted)" }}>
                            {po.auditorNotes || "No additional auditor notes."}
                          </p>
                        </>
                      ) : (
                        <p style={{ color: "var(--ps-text-muted)" }}>
                          Awaiting auditor review.
                        </p>
                      )}
                    </div>
                  </div>

                  {isDeptHead && po.status === "PENDING_APPROVAL" && (
                    <div
                      className="rounded-xl border p-4 space-y-3 text-xs"
                      style={{
                        backgroundColor: "var(--ps-surface-subtle)",
                        borderColor: "var(--ps-border)",
                      }}
                    >
                      <p className="font-semibold">Department Head Review &amp; Approval</p>
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        <div className="md:col-span-2">
                          <label
                            className="block font-medium mb-1"
                            style={{ color: "var(--ps-text-muted)" }}
                          >
                            Justification
                          </label>
                          <input
                            type="text"
                            value={deptJustificationDrafts[po.poId] ?? ""}
                            onChange={(e) =>
                              setDeptJustificationDrafts((prev) => ({
                                ...prev,
                                [po.poId]: e.target.value,
                              }))
                            }
                            className="w-full rounded-lg border px-3 py-1.5 text-xs focus:outline-none focus:ring-2"
                            style={{
                              backgroundColor: "var(--ps-surface)",
                              borderColor: "var(--ps-border)",
                              color: "var(--ps-text)",
                            }}
                          />
                        </div>
                        <div>
                          <label
                            className="block font-medium mb-1"
                            style={{ color: "var(--ps-text-muted)" }}
                          >
                            Contract End Date
                          </label>
                          <input
                            type="date"
                            value={deptEndDateDrafts[po.poId] ?? ""}
                            onChange={(e) =>
                              setDeptEndDateDrafts((prev) => ({
                                ...prev,
                                [po.poId]: e.target.value,
                              }))
                            }
                            className="w-full rounded-lg border px-3 py-1.5 text-xs focus:outline-none focus:ring-2"
                            style={{
                              backgroundColor: "var(--ps-surface)",
                              borderColor: "var(--ps-border)",
                              color: "var(--ps-text)",
                            }}
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          placeholder="Approval/rejection remarks (required to reject)..."
                          value={statusCommentsDrafts[po.poId] ?? ""}
                          onChange={(e) =>
                            setStatusCommentsDrafts((prev) => ({
                              ...prev,
                              [po.poId]: e.target.value,
                            }))
                          }
                          className="flex-1 min-w-[200px] rounded-lg border px-3 py-1.5 text-xs focus:outline-none focus:ring-2"
                          style={{
                            backgroundColor: "var(--ps-surface)",
                            borderColor: "var(--ps-border)",
                            color: "var(--ps-text)",
                          }}
                        />
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleSaveDeptTerms(po)}
                          className="rounded-lg border font-semibold px-3 py-1.5 transition-colors cursor-pointer"
                          style={{
                            backgroundColor: "var(--ps-surface)",
                            borderColor: "var(--ps-border)",
                            color: "var(--ps-text)",
                          }}
                        >
                          Save Terms
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleStatusTransition(po, "APPROVED")}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold px-3.5 py-1.5 transition-colors cursor-pointer"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>Approve</span>
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleStatusTransition(po, "REJECTED")}
                          className="inline-flex items-center gap-1 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold px-3.5 py-1.5 transition-colors cursor-pointer"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          <span>Reject</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {isAuditor && !isClosed && (
                    <div
                      className="rounded-xl border p-4 space-y-2.5 text-xs"
                      style={{
                        backgroundColor: "var(--ps-surface-subtle)",
                        borderColor: "var(--ps-border)",
                      }}
                    >
                      <p className="font-semibold">Audit &amp; Legal Review</p>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <select
                          value={auditRecDrafts[po.poId] ?? "RECOMMEND_APPROVE"}
                          onChange={(e) =>
                            setAuditRecDrafts((prev) => ({
                              ...prev,
                              [po.poId]: e.target.value as
                                | "RECOMMEND_APPROVE"
                                | "RECOMMEND_REJECT",
                            }))
                          }
                          className="rounded-lg border px-3 py-1.5 text-xs font-medium focus:outline-none"
                          style={{
                            backgroundColor: "var(--ps-surface)",
                            borderColor: "var(--ps-border)",
                            color: "var(--ps-text)",
                          }}
                        >
                          <option value="RECOMMEND_APPROVE">RECOMMEND_APPROVE</option>
                          <option value="RECOMMEND_REJECT">RECOMMEND_REJECT</option>
                        </select>
                        <input
                          type="text"
                          placeholder="Enter legal / compliance review notes..."
                          value={auditNotesDrafts[po.poId] ?? ""}
                          onChange={(e) =>
                            setAuditNotesDrafts((prev) => ({
                              ...prev,
                              [po.poId]: e.target.value,
                            }))
                          }
                          className="flex-1 rounded-lg border px-3 py-1.5 text-xs focus:outline-none"
                          style={{
                            backgroundColor: "var(--ps-surface)",
                            borderColor: "var(--ps-border)",
                            color: "var(--ps-text)",
                          }}
                        />
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleSubmitAuditReview(po)}
                          className="inline-flex items-center justify-center gap-1 rounded-lg text-white font-semibold px-3.5 py-1.5 transition-colors cursor-pointer whitespace-nowrap"
                          style={{ backgroundColor: "var(--ps-accent)" }}
                        >
                          {isBusy ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <ShieldCheck className="h-3.5 w-3.5" />
                          )}
                          <span>Submit Audit Review</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {isAdmin && !isClosed && (
                    <div
                      className="rounded-xl border p-4 space-y-3 text-xs"
                      style={{
                        backgroundColor: "var(--ps-surface-subtle)",
                        borderColor: "var(--ps-border)",
                      }}
                    >
                      <p className="font-semibold">
                        Procurement Admin Lifecycle &amp; Contract Controls
                      </p>

                      {canAdminEditDate && (
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="font-medium" style={{ color: "var(--ps-text-muted)" }}>
                            Edit Contract End Date:
                          </label>
                          <input
                            type="date"
                            value={adminEndDateDrafts[po.poId] ?? ""}
                            onChange={(e) =>
                              setAdminEndDateDrafts((prev) => ({
                                ...prev,
                                [po.poId]: e.target.value,
                              }))
                            }
                            className="rounded-lg border px-3 py-1 text-xs focus:outline-none"
                            style={{
                              backgroundColor: "var(--ps-surface)",
                              borderColor: "var(--ps-border)",
                              color: "var(--ps-text)",
                            }}
                          />
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleSaveAdminContractEndDate(po)}
                            className="rounded-lg border font-semibold px-3 py-1 transition-colors cursor-pointer"
                            style={{
                              backgroundColor: "var(--ps-surface)",
                              borderColor: "var(--ps-accent)",
                              color: "var(--ps-accent-text)",
                            }}
                          >
                            Update End Date
                          </button>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          placeholder="Action remarks / comments..."
                          value={statusCommentsDrafts[po.poId] ?? ""}
                          onChange={(e) =>
                            setStatusCommentsDrafts((prev) => ({
                              ...prev,
                              [po.poId]: e.target.value,
                            }))
                          }
                          className="flex-1 min-w-[180px] rounded-lg border px-3 py-1.5 text-xs focus:outline-none"
                          style={{
                            backgroundColor: "var(--ps-surface)",
                            borderColor: "var(--ps-border)",
                            color: "var(--ps-text)",
                          }}
                        />

                        {po.status === "PENDING_APPROVAL" && (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleStatusTransition(po, "APPROVED")}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold px-3.5 py-1.5 transition-colors cursor-pointer"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              <span>Approve</span>
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleStatusTransition(po, "REJECTED")}
                              className="inline-flex items-center gap-1 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold px-3.5 py-1.5 transition-colors cursor-pointer"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              <span>Reject</span>
                            </button>
                          </>
                        )}

                        {po.status === "APPROVED" && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleStatusTransition(po, "ISSUED")}
                            className="inline-flex items-center gap-1 rounded-lg text-white font-semibold px-3.5 py-1.5 transition-colors cursor-pointer"
                            style={{ backgroundColor: "var(--ps-accent)" }}
                          >
                            <Send className="h-3.5 w-3.5" />
                            <span>Issue PO</span>
                          </button>
                        )}

                        {po.status === "ISSUED" && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleSettleInvoice(po)}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold px-3.5 py-1.5 transition-colors cursor-pointer"
                          >
                            <CreditCard className="h-3.5 w-3.5" />
                            <span>Settle Invoice</span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}

        {selectedOrder && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div
              className="fixed inset-0 bg-slate-950/60"
              onClick={() => setSelectedOrder(null)}
              aria-hidden="true"
            />
            <div
              className="relative z-10 rounded-2xl border max-w-2xl w-full shadow-xl overflow-hidden max-h-[85vh] flex flex-col"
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
                <div>
                  <h3 className="font-mono text-base font-bold tabular-nums">
                    {selectedOrder.poNumber} · {selectedOrder.status}
                  </h3>
                  <p className="text-xs mt-0.5" style={{ color: "var(--ps-text-muted)" }}>
                    {selectedOrder.departmentName} · Requested by {selectedOrder.requesterName}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedOrder(null)}
                  aria-label="Close order details modal"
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

              <div className="p-6 space-y-4 overflow-y-auto text-xs">
                <div
                  className="space-y-1.5 p-4 rounded-xl border"
                  style={{
                    backgroundColor: "var(--ps-surface-subtle)",
                    borderColor: "var(--ps-border)",
                  }}
                >
                  <p>
                    <strong>Justification:</strong>{" "}
                    <span style={{ color: "var(--ps-text-muted)" }}>
                      {selectedOrder.justification || "—"}
                    </span>
                  </p>
                  <p>
                    <strong>Contract End Date:</strong>{" "}
                    <span className="font-mono tabular-nums" style={{ color: "var(--ps-text-muted)" }}>
                      {selectedOrder.contractEndDate || "—"}
                    </span>
                  </p>
                  <p>
                    <strong>Auditor Recommendation:</strong>{" "}
                    <span style={{ color: "var(--ps-text-muted)" }}>
                      {selectedOrder.auditorRecommendation || "None"}{" "}
                      {selectedOrder.auditorNotes ? `— ${selectedOrder.auditorNotes}` : ""}
                    </span>
                  </p>
                </div>

                {selectedOrder.items && selectedOrder.items.length > 0 && (
                  <div>
                    <h4 className="font-semibold mb-1.5">Line Items</h4>
                    <div
                      className="divide-y border rounded-xl overflow-hidden"
                      style={{
                        backgroundColor: "var(--ps-surface)",
                        borderColor: "var(--ps-border)",
                      }}
                    >
                      {selectedOrder.items.map((line, idx) => (
                        <div
                          key={idx}
                          className="p-3 flex items-center justify-between gap-2"
                          style={{ borderColor: "var(--ps-border)" }}
                        >
                          <span>
                            <strong>{line.productName}</strong>{" "}
                            <span
                              className="font-mono tabular-nums"
                              style={{ color: "var(--ps-text-muted)" }}
                            >
                              ({line.seatQuantity} seats)
                            </span>
                          </span>
                          <span className="font-mono font-semibold tabular-nums">
                            ${Number(line.subtotal ?? 0).toLocaleString()}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div>
                  <h4 className="font-semibold mb-1.5">Audit Trail</h4>
                  <div className="space-y-2">
                    {(selectedOrder.auditLogs ?? []).map((entry, idx) => (
                      <div
                        key={entry.id ?? idx}
                        className="rounded-xl border p-3"
                        style={{
                          backgroundColor: "var(--ps-surface-subtle)",
                          borderColor: "var(--ps-border)",
                        }}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 font-medium">
                          <span>
                            {entry.actorName}: {entry.previousStatus ?? "NEW"} → {entry.newStatus}
                          </span>
                          <span
                            className="font-mono text-[11px]"
                            style={{ color: "var(--ps-text-muted)" }}
                          >
                            {entry.createdAt || entry.timestamp || ""}
                          </span>
                        </div>
                        {entry.comments && (
                          <p className="mt-1" style={{ color: "var(--ps-text-muted)" }}>
                            {entry.comments}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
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
                  onClick={() => setSelectedOrder(null)}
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