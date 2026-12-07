import { useEffect, useState, type FormEvent } from "react";
import axios from "axios";
import { AlertCircle, Building2, CheckCircle2, Loader2, Shield, Users } from "lucide-react";
import { apiClient } from "../api/apiClient";
import { AppLayout } from "../components/AppLayout";
import { useAuth } from "../context/AuthContext";

type RoleName =
  | "ROLE_EMPLOYEE"
  | "ROLE_DEPARTMENT_HEAD"
  | "ROLE_AUDITOR"
  | "ROLE_PROCUREMENT_ADMIN";

interface DepartmentRow {
  id: number;
  name: string;
  costCenterCode: string;
  annualBudget: number;
  remainingBudget: number;
  reservedBudget: number;
  spentBudget: number;
}

interface AdminUserRow {
  id: number;
  fullName: string;
  email: string;
  role: RoleName;
  departmentId: number | null;
  departmentName: string | null;
  isActive: boolean;
}

interface UserProfileEditDraft {
  email: string;
  departmentId: string;
  isActive: boolean;
}

interface ApiErrorPayload {
  message?: string;
}

const ALL_ROLES: RoleName[] = [
  "ROLE_EMPLOYEE",
  "ROLE_DEPARTMENT_HEAD",
  "ROLE_AUDITOR",
  "ROLE_PROCUREMENT_ADMIN",
];

export function AdminPage() {
  const { user: currentUser } = useAuth();

  const [departments, setDepartments] = useState<DepartmentRow[]>([]);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [budgetDrafts, setBudgetDrafts] = useState<Record<number, string>>({});
  const [budgetErrors, setBudgetErrors] = useState<Record<number, string>>({});
  const [userDrafts, setUserDrafts] = useState<Record<number, UserProfileEditDraft>>({});

  const [newDeptName, setNewDeptName] = useState("");
  const [newCostCenter, setNewCostCenter] = useState("");
  const [newAnnualBudget, setNewAnnualBudget] = useState("");

  const [loading, setLoading] = useState(true);
  const [creatingDept, setCreatingDept] = useState(false);
  const [savingBudgetId, setSavingBudgetId] = useState<number | null>(null);
  const [updatingRoleUserId, setUpdatingRoleUserId] = useState<number | null>(null);
  const [savingUserId, setSavingUserId] = useState<number | null>(null);
const [pendingResetEmails, setPendingResetEmails] = useState<string[]>([]);
const [resetPasswordInputs, setResetPasswordInputs] = useState<Record<number, string>>({});
const [resettingUserId, setResettingUserId] = useState<number | null>(null);

  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);

  async function loadAdminData() {
    setLoading(true);
    setBanner(null);
    try {
      const [deptRes, usersRes] = await Promise.all([
        apiClient.get<DepartmentRow[]>("/departments"),
        apiClient.get<AdminUserRow[]>("/users"),
      ]);
      const deptList = deptRes.data ?? [];
      const userList = usersRes.data ?? [];

      setDepartments(deptList);
      setUsers(userList);

      const nextBudgetDrafts: Record<number, string> = {};
      deptList.forEach((d) => {
        nextBudgetDrafts[d.id] = String(d.annualBudget);
      });
      setBudgetDrafts(nextBudgetDrafts);

      const nextUserDrafts: Record<number, UserProfileEditDraft> = {};
      userList.forEach((u) => {
        nextUserDrafts[u.id] = {
          email: u.email,
          departmentId: u.departmentId !== null ? String(u.departmentId) : "",
          isActive: Boolean(u.isActive),
        };
      });
      setUserDrafts(nextUserDrafts);
    } catch (err) {
      if (axios.isAxiosError<ApiErrorPayload>(err)) {
        setBanner({
          type: "error",
          text: err.response?.data?.message || "Failed to load admin console data.",
        });
      } else {
        setBanner({ type: "error", text: "Unexpected error loading admin console." });
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAdminData();
  }, []);

  async function handleCreateDepartment(e: FormEvent) {
    e.preventDefault();
    setBanner(null);
    const parsedBudget = Number(newAnnualBudget);
    if (Number.isNaN(parsedBudget) || parsedBudget < 0) {
      setBanner({ type: "error", text: "Annual budget must be 0 or greater." });
      return;
    }

    setCreatingDept(true);
    try {
      await apiClient.post("/departments", {
        name: newDeptName.trim(),
        costCenterCode: newCostCenter.trim().toUpperCase(),
        annualBudget: parsedBudget,
      });
      setNewDeptName("");
      setNewCostCenter("");
      setNewAnnualBudget("");
      setBanner({ type: "success", text: "Department cost center created." });
      await loadAdminData();
    } catch (err) {
      if (axios.isAxiosError<ApiErrorPayload>(err)) {
        setBanner({
          type: "error",
          text: err.response?.data?.message || "Could not create department.",
        });
      } else {
        setBanner({ type: "error", text: "Unexpected error creating department." });
      }
    } finally {
      setCreatingDept(false);
    }
  }

  async function handleUpdateBudget(dept: DepartmentRow) {
    const rawValue = budgetDrafts[dept.id] ?? "";
    const nextAnnual = Number(rawValue);
    const committedFloor = Number(dept.reservedBudget) + Number(dept.spentBudget);

    if (Number.isNaN(nextAnnual) || nextAnnual < 0) {
      setBudgetErrors((prev) => ({ ...prev, [dept.id]: "Enter a valid budget >= 0." }));
      return;
    }
    if (nextAnnual < committedFloor) {
      setBudgetErrors((prev) => ({
        ...prev,
        [dept.id]: `Must be >= reserved + spent ($${committedFloor.toLocaleString()}).`,
      }));
      return;
    }

    setBudgetErrors((prev) => {
      const copy = { ...prev };
      delete copy[dept.id];
      return copy;
    });
    setSavingBudgetId(dept.id);
    setBanner(null);

    try {
      await apiClient.patch(`/departments/${dept.id}/budget`, {
        annualBudget: nextAnnual,
      });
      setBanner({ type: "success", text: `Updated annual budget for ${dept.name}.` });
      await loadAdminData();
    } catch (err) {
      if (axios.isAxiosError<ApiErrorPayload>(err)) {
        setBudgetErrors((prev) => ({
          ...prev,
          [dept.id]: err.response?.data?.message || "Budget update rejected.",
        }));
      } else {
        setBudgetErrors((prev) => ({ ...prev, [dept.id]: "Failed to update budget." }));
      }
    } finally {
      setSavingBudgetId(null);
    }
  }

  async function handleRoleChange(targetUser: AdminUserRow, nextRole: RoleName) {
    if (targetUser.id === currentUser?.id) return;
    setUpdatingRoleUserId(targetUser.id);
    setBanner(null);

    try {
      await apiClient.patch(`/users/${targetUser.id}/role`, { role: nextRole });
      setUsers((prev) =>
        prev.map((u) => (u.id === targetUser.id ? { ...u, role: nextRole } : u))
      );
      setBanner({
        type: "success",
        text: `Updated ${targetUser.email} to ${nextRole} and revoked active refresh tokens.`,
      });
    } catch (err) {
      if (axios.isAxiosError<ApiErrorPayload>(err)) {
        setBanner({
          type: "error",
          text: err.response?.data?.message || "Failed to update user role.",
        });
      } else {
        setBanner({ type: "error", text: "Unexpected error updating role." });
      }
    } finally {
      setUpdatingRoleUserId(null);
    }
  }

  function updateUserDraftField<K extends keyof UserProfileEditDraft>(
    userId: number,
    fallback: AdminUserRow,
    field: K,
    value: UserProfileEditDraft[K]
  ) {
    setUserDrafts((prev) => {
      const current = prev[userId] ?? {
        email: fallback.email,
        departmentId: fallback.departmentId !== null ? String(fallback.departmentId) : "",
        isActive: Boolean(fallback.isActive),
      };
      return {
        ...prev,
        [userId]: {
          ...current,
          [field]: value,
        },
      };
    });
  }

  async function handleSaveUserDetails(targetUser: AdminUserRow) {
    const draft = userDrafts[targetUser.id] ?? {
      email: targetUser.email,
      departmentId: targetUser.departmentId !== null ? String(targetUser.departmentId) : "",
      isActive: Boolean(targetUser.isActive),
    };

    const normalizedEmail = draft.email.trim().toLowerCase();
    if (!normalizedEmail || !normalizedEmail.includes("@")) {
      setBanner({ type: "error", text: "Please enter a valid email address." });
      return;
    }

    const parsedDeptId = draft.departmentId ? Number(draft.departmentId) : null;
    const isSelf = targetUser.id === currentUser?.id;

    setSavingUserId(targetUser.id);
    setBanner(null);

    try {
      await apiClient.patch(`/users/${targetUser.id}`, {
        email: normalizedEmail,
        departmentId: parsedDeptId,
        isActive: isSelf ? targetUser.isActive : draft.isActive,
      });

      const matchedDept = departments.find((d) => d.id === parsedDeptId) ?? null;
      setUsers((prev) =>
        prev.map((u) =>
          u.id === targetUser.id
            ? {
                ...u,
                email: normalizedEmail,
                departmentId: parsedDeptId,
                departmentName: matchedDept ? matchedDept.name : null,
                isActive: isSelf ? u.isActive : draft.isActive,
              }
            : u
        )
      );

      setBanner({
        type: "success",
        text: `Updated details and approval status for ${normalizedEmail}.`,
      });
    } catch (err) {
      if (axios.isAxiosError<ApiErrorPayload>(err)) {
        setBanner({
          type: "error",
          text:
            err.response?.data?.message ||
            "Could not update user details. Ensure PATCH /api/v1/users/{id} is implemented on the backend.",
        });
      } else {
        setBanner({ type: "error", text: "Unexpected error saving user details." });
      }
    } finally {
      setSavingUserId(null);
    }
  }

  const pendingApprovalCount = users.filter((u) => !u.isActive).length;

  return (
    <AppLayout>
      <div className="space-y-6" style={{ color: "var(--ps-text)" }}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className="h-10 w-10 rounded-lg border flex items-center justify-center shrink-0"
              style={{
                backgroundColor: "var(--ps-accent-soft)",
                borderColor: "var(--ps-border)",
                color: "var(--ps-accent-text)",
              }}
            >
              <Shield className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight">Admin Console</h1>
              <p className="text-sm mt-0.5" style={{ color: "var(--ps-text-muted)" }}>
                Approve employee access requests, manage cost centers, and assign RBAC roles.
              </p>
            </div>
          </div>

          {pendingApprovalCount > 0 && (
            <span className="rounded-full border border-amber-200 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/50 px-3 py-1 font-mono text-xs font-semibold tabular-nums text-amber-800 dark:text-amber-200">
              {pendingApprovalCount} pending approval
            </span>
          )}
        </div>

        {banner && (
          <div
            role={banner.type === "error" ? "alert" : "status"}
            className={`rounded-xl border p-4 text-sm flex items-center gap-2.5 ${
              banner.type === "success"
                ? "bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/50 dark:border-emerald-800/70 dark:text-emerald-200"
                : "bg-red-50 border-red-200 text-red-700 dark:bg-red-950/50 dark:border-red-800/70 dark:text-red-200"
            }`}
          >
            {banner.type === "success" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
            )}
            <span className="font-medium">{banner.text}</span>
          </div>
        )}

        {loading ? (
          <div
            className="rounded-xl border p-10 flex items-center justify-center gap-2.5 text-sm"
            style={{
              backgroundColor: "var(--ps-surface)",
              borderColor: "var(--ps-border)",
              color: "var(--ps-text-muted)",
            }}
          >
            <Loader2 className="h-5 w-5 animate-spin" style={{ color: "var(--ps-accent-text)" }} />
            <span>Loading departments and users...</span>
          </div>
        ) : (
          <>
            <section
              className="rounded-xl border p-6 space-y-5 transition-colors"
              style={{
                backgroundColor: "var(--ps-surface)",
                borderColor: "var(--ps-border)",
              }}
            >
              <div className="flex items-center gap-2">
                <Building2 className="h-5 w-5 shrink-0" style={{ color: "var(--ps-accent-text)" }} />
                <h2 className="text-base font-bold">Departments &amp; Budgets</h2>
              </div>

              <form
                onSubmit={(e) => void handleCreateDepartment(e)}
                className="grid grid-cols-1 md:grid-cols-4 gap-3 p-4 rounded-xl border"
                style={{
                  backgroundColor: "var(--ps-surface-subtle)",
                  borderColor: "var(--ps-border)",
                }}
              >
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={newDeptName}
                  onChange={(e) => setNewDeptName(e.target.value)}
                  placeholder="Department Name"
                  className="px-3 py-2 text-sm rounded-lg border focus:outline-none focus:ring-2"
                  style={{
                    backgroundColor: "var(--ps-surface)",
                    borderColor: "var(--ps-border)",
                    color: "var(--ps-text)",
                  }}
                />
                <input
                  type="text"
                  required
                  maxLength={30}
                  value={newCostCenter}
                  onChange={(e) => setNewCostCenter(e.target.value)}
                  placeholder="Cost Center (e.g., CC-FIN-303)"
                  className="px-3 py-2 text-sm rounded-lg border focus:outline-none focus:ring-2"
                  style={{
                    backgroundColor: "var(--ps-surface)",
                    borderColor: "var(--ps-border)",
                    color: "var(--ps-text)",
                  }}
                />
                <input
                  type="number"
                  required
                  min={0}
                  step="0.01"
                  value={newAnnualBudget}
                  onChange={(e) => setNewAnnualBudget(e.target.value)}
                  placeholder="Initial Annual Budget ($)"
                  className="px-3 py-2 text-sm font-mono tabular-nums rounded-lg border focus:outline-none focus:ring-2"
                  style={{
                    backgroundColor: "var(--ps-surface)",
                    borderColor: "var(--ps-border)",
                    color: "var(--ps-text)",
                  }}
                />
                <button
                  type="submit"
                  disabled={creatingDept}
                  className="ps-accent-btn inline-flex items-center justify-center gap-1.5 rounded-lg disabled:opacity-50 text-sm font-semibold px-4 py-2 transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
                >
                  {creatingDept && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>Create Department</span>
                </button>
              </form>

              <div
                className="overflow-x-auto rounded-xl border"
                style={{ borderColor: "var(--ps-border)" }}
              >
                <table className="w-full text-left border-collapse text-sm">
                  <thead
                    className="border-b"
                    style={{
                      backgroundColor: "var(--ps-surface-subtle)",
                      borderColor: "var(--ps-border)",
                    }}
                  >
                    <tr className="text-xs font-semibold" style={{ color: "var(--ps-text-muted)" }}>
                      <th className="py-3 px-4">Department</th>
                      <th className="py-3 px-4">Code</th>
                      <th className="py-3 px-4">Remaining</th>
                      <th className="py-3 px-4">Reserved</th>
                      <th className="py-3 px-4">Spent</th>
                      <th className="py-3 px-4">Annual Budget ($)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y" style={{ borderColor: "var(--ps-border)" }}>
                    {departments.map((dept) => {
                      const floor = Number(dept.reservedBudget) + Number(dept.spentBudget);
                      return (
                        <tr
                          key={dept.id}
                          className="align-top transition-colors"
                          style={{ borderColor: "var(--ps-border)" }}
                        >
                          <td className="py-3.5 px-4 font-semibold">{dept.name}</td>
                          <td
                            className="py-3.5 px-4 font-mono text-xs whitespace-nowrap"
                            style={{ color: "var(--ps-text-muted)" }}
                          >
                            {dept.costCenterCode}
                          </td>
                          <td className="py-3.5 px-4 font-mono tabular-nums whitespace-nowrap">
                            ${Number(dept.remainingBudget).toLocaleString()}
                          </td>
                          <td className="py-3.5 px-4 font-mono tabular-nums whitespace-nowrap">
                            ${Number(dept.reservedBudget).toLocaleString()}
                          </td>
                          <td className="py-3.5 px-4 font-mono tabular-nums whitespace-nowrap">
                            ${Number(dept.spentBudget).toLocaleString()}
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="flex items-center gap-2">
                              <input
                                type="number"
                                min={floor}
                                step="0.01"
                                value={budgetDrafts[dept.id] ?? String(dept.annualBudget)}
                                onChange={(e) =>
                                  setBudgetDrafts((prev) => ({
                                    ...prev,
                                    [dept.id]: e.target.value,
                                  }))
                                }
                                className="w-32 px-2.5 py-1.5 font-mono text-xs tabular-nums rounded-lg border focus:outline-none"
                                style={{
                                  backgroundColor: "var(--ps-surface-subtle)",
                                  borderColor: "var(--ps-border)",
                                  color: "var(--ps-text)",
                                }}
                              />
                              <button
                                type="button"
                                disabled={savingBudgetId === dept.id}
                                onClick={() => void handleUpdateBudget(dept)}
                                className="ps-accent-btn rounded-lg disabled:opacity-50 text-xs font-semibold px-3 py-1.5 transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
                              >
                                {savingBudgetId === dept.id ? "Saving..." : "Save"}
                              </button>
                            </div>
                            <p
                              className="font-mono text-[11px] tabular-nums mt-1"
                              style={{ color: "var(--ps-text-muted)" }}
                            >
                              Floor: ${floor.toLocaleString()}
                            </p>
                            {budgetErrors[dept.id] && (
                              <p className="text-xs font-medium text-red-600 dark:text-red-400 mt-1">
                                {budgetErrors[dept.id]}
                              </p>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            <section
              className="rounded-xl border p-6 space-y-4 transition-colors"
              style={{
                backgroundColor: "var(--ps-surface)",
                borderColor: "var(--ps-border)",
              }}
            >
              <div className="flex items-center gap-2">
                <Users className="h-5 w-5 shrink-0" style={{ color: "var(--ps-accent-text)" }} />
                <h2 className="text-base font-bold">Users, Approval Status &amp; Roles</h2>
              </div>
            <button
              type="button"
              onClick={() => {
                const regUrl = ` ${window.location.origin}/register `;
                void navigator.clipboard?.writeText(regUrl);
                setBanner({ type: "success", text: ` Registration link ready: ${regUrl} ` });
              }}
              className="px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer"
              style={{
                backgroundColor: "var(--ps-surface-subtle)",
                borderColor: "var(--ps-border)",
                color: "var(--ps-text)",
              }}
            >
              Share Register Link (/register)
            </button>

              <div
                className="overflow-x-auto rounded-xl border"
                style={{ borderColor: "var(--ps-border)" }}
              >
                <table className="w-full text-left border-collapse text-sm">
                  <thead
                    className="border-b"
                    style={{
                      backgroundColor: "var(--ps-surface-subtle)",
                      borderColor: "var(--ps-border)",
                    }}
                  >
                    <tr className="text-xs font-semibold" style={{ color: "var(--ps-text-muted)" }}>
                      <th className="py-3 px-4">Name</th>
                      <th className="py-3 px-4">Email</th>
                      <th className="py-3 px-4">Department</th>
                      <th className="py-3 px-4">Approval Status</th>
                      <th className="py-3 px-4">Role</th>
                      <th className="py-3 px-4">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y" style={{ borderColor: "var(--ps-border)" }}>
                    {users.map((u) => {
                      const isSelf = u.id === currentUser?.id;
                      const draft = userDrafts[u.id] ?? {
                        email: u.email,
                        departmentId: u.departmentId !== null ? String(u.departmentId) : "",
                        isActive: Boolean(u.isActive),
                      };

                      return (
                        <tr
                          key={u.id}
                          className="align-middle transition-colors"
                          style={{ borderColor: "var(--ps-border)" }}
                        >
                          <td className="py-3.5 px-4 font-semibold whitespace-nowrap">
                            {u.fullName}
                          </td>
                          <td className="py-3.5 px-4 text-xs">
                            <input
                              type="email"
                              maxLength={120}
                              value={draft.email}
                              onChange={(e) =>
                                updateUserDraftField(u.id, u, "email", e.target.value)
                              }
                              className="w-48 px-2.5 py-1.5 text-xs rounded-lg border focus:outline-none"
                              style={{
                                backgroundColor: "var(--ps-surface-subtle)",
                                borderColor: "var(--ps-border)",
                                color: "var(--ps-text)",
                              }}
                            />
                          </td>
                          <td className="py-3.5 px-4 text-xs">
                            <select
                              value={draft.departmentId}
                              onChange={(e) =>
                                updateUserDraftField(u.id, u, "departmentId", e.target.value)
                              }
                              className="px-2.5 py-1.5 text-xs rounded-lg border focus:outline-none cursor-pointer"
                              style={{
                                backgroundColor: "var(--ps-surface-subtle)",
                                borderColor: "var(--ps-border)",
                                color: "var(--ps-text)",
                              }}
                            >
                              <option value="">Unassigned</option>
                              {departments.map((d) => (
                                <option key={d.id} value={String(d.id)}>
                                  {d.name} ({d.costCenterCode})
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-3.5 px-4 text-xs">
                            <select
                              value={draft.isActive ? "ACTIVE" : "INACTIVE"}
                              disabled={isSelf}
                              onChange={(e) =>
                                updateUserDraftField(
                                  u.id,
                                  u,
                                  "isActive",
                                  e.target.value === "ACTIVE"
                                )
                              }
                              title={
                                isSelf
                                  ? "You cannot deactivate your own admin account"
                                  : "Admin approval / account active status"
                              }
                              className={`px-2.5 py-1.5 text-xs rounded-lg border font-semibold cursor-pointer ${
                                draft.isActive
                                  ? "bg-emerald-50 border-emerald-200 text-emerald-700 dark:bg-emerald-950/50 dark:border-emerald-800/70 dark:text-emerald-300"
                                  : "bg-amber-50 border-amber-200 text-amber-800 dark:bg-amber-950/50 dark:border-amber-800/70 dark:text-amber-300"
                              } disabled:opacity-60 disabled:cursor-not-allowed`}
                            >
                              <option value="ACTIVE">Approved (Active)</option>
                              <option value="INACTIVE">Pending Approval (Inactive)</option>
                            </select>
                          {pendingResetEmails.includes(u.email.trim().toLowerCase()) && (
                            <span className="mt-1 inline-block px-2 py-0.5 text-[11px] font-semibold rounded-full bg-rose-100 text-rose-800 border border-rose-200">
                              Reset Pending
                            </span>
                          )}
                          </td>
                          <td className="py-3.5 px-4">
                            <select
                              value={u.role}
                              disabled={isSelf || updatingRoleUserId === u.id}
                              onChange={(e) =>
                                void handleRoleChange(u, e.target.value as RoleName)
                              }
                              title={
                                isSelf
                                  ? "You cannot modify your own admin role"
                                  : "Assign RBAC role"
                              }
                              className="px-2.5 py-1.5 font-mono text-xs rounded-lg border disabled:opacity-50 focus:outline-none cursor-pointer disabled:cursor-not-allowed"
                              style={{
                                backgroundColor: "var(--ps-surface-subtle)",
                                borderColor: "var(--ps-border)",
                                color: "var(--ps-text)",
                              }}
                            >
                              {ALL_ROLES.map((r) => (
                                <option key={r} value={r}>
                                  {r}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-3.5 px-4">
                            <button
                              type="button"
                              disabled={savingUserId === u.id}
                              onClick={() => void handleSaveUserDetails(u)}
                              className="ps-accent-btn rounded-lg disabled:opacity-50 text-xs font-semibold px-3 py-1.5 transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
                            >
                              {savingUserId === u.id ? "Saving..." : "Save User"}
                            </button>
                          </td>
                        <div className="mt-2 flex items-center gap-1.5">
                          <input
                            type="text"
                            placeholder="Default: ProcureShield@123"
                            value={resetPasswordInputs[u.id] ?? ""}
                            onChange={(e) =>
                              setResetPasswordInputs((prev) => ({ ...prev, [u.id]: e.target.value }))
                            }
                            className="w-36 px-2 py-1 text-xs rounded-lg border focus:outline-none"
                            style={{
                              backgroundColor: "var(--ps-surface-subtle)",
                              borderColor: "var(--ps-border)",
                              color: "var(--ps-text)",
                            }}
                          />
                          <button
                            type="button"
                            disabled={resettingUserId === u.id}
                            onClick={async () => {
                              setResettingUserId(u.id);
                              try {
                                const pw = (resetPasswordInputs[u.id] ?? "").trim() || "ProcureShield@123";
                                await axios.post("/auth/admin/approve-reset", { email: u.email, newPassword: pw });
                                setPendingResetEmails((prev) =>
                                  prev.filter((item) => item !== u.email.trim().toLowerCase())
                                );
                                setBanner({
                                  type: "success",
                                  text: ` Password reset approved for ${u.email} (password: ${pw}). `,
                                });
                              } finally {
                                setResettingUserId(null);
                              }
                            }}
                            className="px-2.5 py-1 text-xs font-semibold rounded-lg border cursor-pointer disabled:opacity-50 whitespace-nowrap"
                            style={{
                              backgroundColor: "var(--ps-surface-subtle)",
                              borderColor: "var(--ps-border)",
                              color: "var(--ps-text)",
                            }}
                          >
                            {resettingUserId === u.id ? "Resetting..." : "Reset Password"}
                          </button>
                        </div>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </div>
    </AppLayout>
  );
}