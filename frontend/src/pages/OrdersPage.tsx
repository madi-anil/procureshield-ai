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
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "ISSUED":
      return "bg-blue-50 text-blue-700 border-blue-200";
    case "APPROVED":
      return "bg-indigo-50 text-indigo-700 border-indigo-200";
    case "REJECTED":
      return "bg-red-50 text-red-700 border-red-200";
    default:
      return "bg-amber-50 text-amber-800 border-amber-200";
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

  // Per-PO draft states for Dept Head, Auditor, and Admin workflow controls
  const [deptJustificationDrafts, setDeptJustificationDrafts] = useState<Record<number, string>>({});
  const [deptEndDateDrafts, setDeptEndDateDrafts] = useState<Record<number, string>>({});
  const [statusCommentsDrafts, setStatusCommentsDrafts] = useState<Record<number, string>>({});

  const [auditRecDrafts, setAuditRecDrafts] = useState<
    Record<number, "RECOMMEND_APPROVE" | "RECOMMEND_REJECT">
  >({});
  const [auditNotesDrafts, setAuditNotesDrafts] = useState<Record<number, string>>({});

  const [adminEndDateDrafts, setAdminEndDateDrafts] = useState<Record<number, string>>({});

  // Detail modal state
  const [selectedOrder, setSelectedOrder] = useState<OrderRecord | null>(null);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.get<OrderRecord[] | { content?: OrderRecord[] }>("/orders");
      const list = Array.isArray(res.data) ? res.data : res.data.content ?? [];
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
      // If Department Head is approving a PENDING_APPROVAL order and edited terms, save terms first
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
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Purchase Orders &amp; Settlement</h1>
            <p className="text-sm text-slate-500">
              Review justifications, contract dates, legal audit recommendations, and PO lifecycle steps.
            </p>
          </div>
          {role && (
            <span className="inline-flex items-center self-start sm:self-auto text-xs font-semibold px-3 py-1 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
              {role}
            </span>
          )}
        </div>

        {toast && (
          <div
            role="status"
            className={`rounded-xl border p-3.5 flex items-center justify-between gap-3 text-sm ${
              toast.type === "success"
                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                : "bg-red-50 border-red-200 text-red-800"
            }`}
          >
            <div className="flex items-center gap-2">
              {toast.type === "success" ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
              )}
              <span>{toast.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Dismiss notification"
              className="text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {loading && (
          <div className="bg-white rounded-xl border border-slate-200 p-10 flex items-center justify-center gap-2 text-slate-600">
            <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
            <span>Loading purchase orders...</span>
          </div>
        )}

        {!loading && error && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 p-4 flex items-center gap-2.5 text-sm text-red-700"
          >
            <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
            <span>{error}</span>
          </div>
        )}

        {!loading && !error && orders.length === 0 && (
          <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-sm text-slate-500">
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
                <div
                  key={po.poId}
                  className="bg-white rounded-xl border border-slate-200 p-5 space-y-4 shadow-2xs"
                >
                  {/* Header */}
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2.5">
                        <h2 className="text-base font-bold text-slate-900">{po.poNumber}</h2>
                        <span
                          className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border ${getStatusBadgeStyle(
                            po.status
                          )}`}
                        >
                          {po.status}
                        </span>
                        {po.requiresEscalation && (
                          <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200">
                            Escalation Required
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 mt-1">
                        Requester: <span className="font-medium text-slate-700">{po.requesterName}</span> ·
                        Department: <span className="font-medium text-slate-700">{po.departmentName}</span>
                      </p>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="text-right">
                        <p className="text-base font-bold text-slate-900">
                          ${Number(po.totalAmount ?? 0).toLocaleString()}
                        </p>
                        {po.highestAiRiskScore !== null && po.highestAiRiskScore !== undefined && (
                          <p className="text-xs text-slate-500">
                            Peak Risk Score: {po.highestAiRiskScore}
                          </p>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => void handleOpenDetail(po)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium px-3 py-2 cursor-pointer"
                      >
                        <FileText className="h-3.5 w-3.5 text-blue-600" />
                        <span>Details &amp; Audit Log</span>
                      </button>
                    </div>
                  </div>

                  {/* Justification, Contract End Date & Auditor Recommendation */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 bg-slate-50 rounded-lg p-3.5 border border-slate-200 text-xs">
                    <div className="space-y-1">
                      <p className="font-semibold text-slate-700">Business Justification</p>
                      <p className="text-slate-600">
                        {po.justification || "No justification recorded."}
                      </p>
                      <p className="text-slate-500 pt-1 inline-flex items-center gap-1">
                        <Calendar className="h-3.5 w-3.5 text-slate-400" />
                        <span>Contract End Date:</span>
                        <strong className="text-slate-800">
                          {po.contractEndDate || "Not specified"}
                        </strong>
                      </p>
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center gap-1.5">
                        <ShieldCheck className="h-3.5 w-3.5 text-indigo-600" />
                        <p className="font-semibold text-slate-700">Auditor Legal Recommendation</p>
                      </div>
                      {po.auditorRecommendation ? (
                        <>
                          <span
                            className={`inline-block font-semibold px-2 py-0.5 rounded border ${
                              po.auditorRecommendation === "RECOMMEND_APPROVE"
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                : "bg-red-50 text-red-700 border-red-200"
                            }`}
                          >
                            {po.auditorRecommendation}
                          </span>
                          <p className="text-slate-600">
                            {po.auditorNotes || "No additional auditor notes."}
                          </p>
                        </>
                      ) : (
                        <p className="text-slate-500">Awaiting auditor review.</p>
                      )}
                    </div>
                  </div>

                  {/* ROLE_DEPARTMENT_HEAD Controls on PENDING_APPROVAL */}
                  {isDeptHead && po.status === "PENDING_APPROVAL" && (
                    <div className="rounded-lg border border-indigo-200 bg-indigo-50/40 p-3.5 space-y-3 text-xs">
                      <p className="font-semibold text-indigo-950">
                        Department Head Review &amp; Approval
                      </p>
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                        <div className="md:col-span-2">
                          <label className="block text-slate-600 mb-1">Justification</label>
                          <input
                            type="text"
                            value={deptJustificationDrafts[po.poId] ?? ""}
                            onChange={(e) =>
                              setDeptJustificationDrafts((prev) => ({
                                ...prev,
                                [po.poId]: e.target.value,
                              }))
                            }
                            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-slate-600 mb-1">Contract End Date</label>
                          <input
                            type="date"
                            value={deptEndDateDrafts[po.poId] ?? ""}
                            onChange={(e) =>
                              setDeptEndDateDrafts((prev) => ({
                                ...prev,
                                [po.poId]: e.target.value,
                              }))
                            }
                            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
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
                          className="flex-1 min-w-[200px] rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                        />
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleSaveDeptTerms(po)}
                          className="rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-medium px-3 py-1.5 cursor-pointer"
                        >
                          Save Terms
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleStatusTransition(po, "APPROVED")}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-medium px-3 py-1.5 cursor-pointer"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>Approve</span>
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleStatusTransition(po, "REJECTED")}
                          className="inline-flex items-center gap-1 rounded-lg bg-red-600 hover:bg-red-700 text-white font-medium px-3 py-1.5 cursor-pointer"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          <span>Reject</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* ROLE_AUDITOR Audit & Legal Review Panel */}
                  {isAuditor && !isClosed && (
                    <div className="rounded-lg border border-amber-200 bg-amber-50/40 p-3.5 space-y-2.5 text-xs">
                      <p className="font-semibold text-amber-950">Audit &amp; Legal Review</p>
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
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium"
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
                          className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                        />
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleSubmitAuditReview(po)}
                          className="inline-flex items-center justify-center gap-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-medium px-3.5 py-1.5 cursor-pointer"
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

                  {/* ROLE_PROCUREMENT_ADMIN Contract Terms, Approval, Issue & Settlement */}
                  {isAdmin && !isClosed && (
                    <div className="rounded-lg border border-blue-200 bg-blue-50/40 p-3.5 space-y-3 text-xs">
                      <p className="font-semibold text-blue-950">
                        Procurement Admin Lifecycle &amp; Contract Controls
                      </p>

                      {canAdminEditDate && (
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="text-slate-700 font-medium">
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
                            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs"
                          />
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleSaveAdminContractEndDate(po)}
                            className="rounded-lg border border-blue-300 bg-white hover:bg-blue-50 text-blue-700 font-medium px-3 py-1 cursor-pointer"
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
                          className="flex-1 min-w-[180px] rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                        />

                        {po.status === "PENDING_APPROVAL" && (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleStatusTransition(po, "APPROVED")}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-medium px-3 py-1.5 cursor-pointer"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              <span>Approve</span>
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleStatusTransition(po, "REJECTED")}
                              className="inline-flex items-center gap-1 rounded-lg bg-red-600 hover:bg-red-700 text-white font-medium px-3 py-1.5 cursor-pointer"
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
                            className="inline-flex items-center gap-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium px-3 py-1.5 cursor-pointer"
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
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-medium px-3.5 py-1.5 cursor-pointer"
                          >
                            <CreditCard className="h-3.5 w-3.5" />
                            <span>Settle Invoice</span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Order Detail & Immutable Audit Log Modal */}
        {selectedOrder && (
          <div className="fixed inset-0 z-40 bg-slate-900/40 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl border border-slate-200 max-w-2xl w-full p-6 shadow-xl space-y-4 max-h-[85vh] overflow-y-auto">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-lg font-bold text-slate-900">
                    {selectedOrder.poNumber} · {selectedOrder.status}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {selectedOrder.departmentName} · Requested by {selectedOrder.requesterName}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedOrder(null)}
                  className="text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="text-xs space-y-1 bg-slate-50 p-3 rounded-lg border border-slate-200">
                <p>
                  <strong>Justification:</strong> {selectedOrder.justification || "—"}
                </p>
                <p>
                  <strong>Contract End Date:</strong> {selectedOrder.contractEndDate || "—"}
                </p>
                <p>
                  <strong>Auditor Recommendation:</strong>{" "}
                  {selectedOrder.auditorRecommendation || "None"}{" "}
                  {selectedOrder.auditorNotes ? `— ${selectedOrder.auditorNotes}` : ""}
                </p>
              </div>

              {selectedOrder.items && selectedOrder.items.length > 0 && (
                <div>
                  <h4 className="text-xs font-semibold text-slate-800 mb-1.5">Line Items</h4>
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg text-xs">
                    {selectedOrder.items.map((line, idx) => (
                      <div key={idx} className="p-2.5 flex justify-between">
                        <span>
                          <strong>{line.productName}</strong> ({line.seatQuantity} seats)
                        </span>
                        <span className="font-semibold">
                          ${Number(line.subtotal ?? 0).toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <h4 className="text-xs font-semibold text-slate-800 mb-1.5">Audit Trail</h4>
                <div className="space-y-2 text-xs">
                  {(selectedOrder.auditLogs ?? []).map((entry, idx) => (
                    <div
                      key={entry.id ?? idx}
                      className="rounded-lg border border-slate-200 bg-slate-50 p-2.5"
                    >
                      <div className="flex justify-between font-medium text-slate-800">
                        <span>
                          {entry.actorName}: {entry.previousStatus ?? "NEW"} → {entry.newStatus}
                        </span>
                        <span className="text-slate-400">
                          {entry.createdAt || entry.timestamp || ""}
                        </span>
                      </div>
                      {entry.comments && <p className="text-slate-600 mt-1">{entry.comments}</p>}
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedOrder(null)}
                  className="rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium px-4 py-2 cursor-pointer"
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
