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
    loadAdminData();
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
        text: `Updated details for ${normalizedEmail}.`,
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

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center gap-2">
          <Shield className="h-6 w-6 text-blue-600" />
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Admin Console</h1>
            <p className="text-xs text-slate-500">
              Manage cost centers, annual budgets, and employee RBAC roles.
            </p>
          </div>
        </div>

        {banner && (
          <div
            role={banner.type === "error" ? "alert" : "status"}
            className={`rounded-xl border p-3.5 text-sm flex items-center gap-2 ${
              banner.type === "success"
                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                : "bg-red-50 border-red-200 text-red-700"
            }`}
          >
            {banner.type === "success" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
            )}
            <span>{banner.text}</span>
          </div>
        )}

        {loading ? (
          <div className="bg-white rounded-xl border border-slate-200 p-10 flex items-center justify-center gap-2 text-sm text-slate-600">
            <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
            <span>Loading departments and users...</span>
          </div>
        ) : (
          <>
            <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-5">
              <div className="flex items-center gap-2">
                <Building2 className="h-5 w-5 text-blue-600" />
                <h2 className="text-lg font-bold text-slate-900">Departments &amp; Budgets</h2>
              </div>

              <form
                onSubmit={handleCreateDepartment}
                className="grid grid-cols-1 md:grid-cols-4 gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200"
              >
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={newDeptName}
                  onChange={(e) => setNewDeptName(e.target.value)}
                  placeholder="Department Name"
                  className="px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white"
                />
                <input
                  type="text"
                  required
                  maxLength={30}
                  value={newCostCenter}
                  onChange={(e) => setNewCostCenter(e.target.value)}
                  placeholder="Cost Center (e.g., CC-FIN-303)"
                  className="px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white"
                />
                <input
                  type="number"
                  required
                  min={0}
                  step="0.01"
                  value={newAnnualBudget}
                  onChange={(e) => setNewAnnualBudget(e.target.value)}
                  placeholder="Initial Annual Budget ($)"
                  className="px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white"
                />
                <button
                  type="submit"
                  disabled={creatingDept}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white text-sm font-medium px-4 py-2 cursor-pointer"
                >
                  {creatingDept && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>Create Department</span>
                </button>
              </form>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs text-slate-500">
                      <th className="py-2.5 pr-3">Department</th>
                      <th className="py-2.5 px-3">Code</th>
                      <th className="py-2.5 px-3">Remaining</th>
                      <th className="py-2.5 px-3">Reserved</th>
                      <th className="py-2.5 px-3">Spent</th>
                      <th className="py-2.5 pl-3">Annual Budget ($)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {departments.map((dept) => {
                      const floor = Number(dept.reservedBudget) + Number(dept.spentBudget);
                      return (
                        <tr key={dept.id} className="align-top">
                          <td className="py-3 pr-3 font-medium text-slate-900">{dept.name}</td>
                          <td className="py-3 px-3 text-xs text-slate-600">
                            {dept.costCenterCode}
                          </td>
                          <td className="py-3 px-3 text-slate-700">
                            ${Number(dept.remainingBudget).toLocaleString()}
                          </td>
                          <td className="py-3 px-3 text-slate-700">
                            ${Number(dept.reservedBudget).toLocaleString()}
                          </td>
                          <td className="py-3 px-3 text-slate-700">
                            ${Number(dept.spentBudget).toLocaleString()}
                          </td>
                          <td className="py-3 pl-3">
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
                                className="w-32 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300"
                              />
                              <button
                                type="button"
                                disabled={savingBudgetId === dept.id}
                                onClick={() => handleUpdateBudget(dept)}
                                className="rounded-lg bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 text-white text-xs font-medium px-3 py-1.5 cursor-pointer"
                              >
                                {savingBudgetId === dept.id ? "Saving..." : "Save"}
                              </button>
                            </div>
                            <p className="text-[11px] text-slate-400 mt-1">
                              Floor: ${floor.toLocaleString()}
                            </p>
                            {budgetErrors[dept.id] && (
                              <p className="text-xs text-red-600 mt-1">{budgetErrors[dept.id]}</p>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
              <div className="flex items-center gap-2">
                <Users className="h-5 w-5 text-blue-600" />
                <h2 className="text-lg font-bold text-slate-900">Users &amp; Roles</h2>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs text-slate-500">
                      <th className="py-2.5 pr-3">Name</th>
                      <th className="py-2.5 px-3">Email</th>
                      <th className="py-2.5 px-3">Department</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3">Role</th>
                      <th className="py-2.5 pl-3">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {users.map((u) => {
                      const isSelf = u.id === currentUser?.id;
                      const draft = userDrafts[u.id] ?? {
                        email: u.email,
                        departmentId: u.departmentId !== null ? String(u.departmentId) : "",
                        isActive: Boolean(u.isActive),
                      };

                      return (
                        <tr key={u.id} className="align-middle">
                          <td className="py-3 pr-3 font-medium text-slate-900">{u.fullName}</td>
                          <td className="py-3 px-3 text-xs">
                            <input
                              type="email"
                              maxLength={120}
                              value={draft.email}
                              onChange={(e) =>
                                updateUserDraftField(u.id, u, "email", e.target.value)
                              }
                              className="w-48 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white text-slate-800"
                            />
                          </td>
                          <td className="py-3 px-3 text-xs">
                            <select
                              value={draft.departmentId}
                              onChange={(e) =>
                                updateUserDraftField(u.id, u, "departmentId", e.target.value)
                              }
                              className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white text-slate-800"
                            >
                              <option value="">Unassigned</option>
                              {departments.map((d) => (
                                <option key={d.id} value={String(d.id)}>
                                  {d.name} ({d.costCenterCode})
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-3 px-3 text-xs">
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
                                  : "Account status"
                              }
                              className={`px-2.5 py-1.5 text-xs rounded-lg border font-medium ${
                                draft.isActive
                                  ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                                  : "bg-slate-100 border-slate-300 text-slate-600"
                              } disabled:opacity-60`}
                            >
                              <option value="ACTIVE">Active</option>
                              <option value="INACTIVE">Inactive</option>
                            </select>
                          </td>
                          <td className="py-3 px-3">
                            <select
                              value={u.role}
                              disabled={isSelf || updatingRoleUserId === u.id}
                              onChange={(e) => handleRoleChange(u, e.target.value as RoleName)}
                              title={
                                isSelf
                                  ? "You cannot modify your own admin role"
                                  : "Assign RBAC role"
                              }
                              className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white disabled:bg-slate-100 disabled:text-slate-500"
                            >
                              {ALL_ROLES.map((r) => (
                                <option key={r} value={r}>
                                  {r}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-3 pl-3">
                            <button
                              type="button"
                              disabled={savingUserId === u.id}
                              onClick={() => handleSaveUserDetails(u)}
                              className="rounded-lg bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 text-white text-xs font-medium px-3 py-1.5 cursor-pointer"
                            >
                              {savingUserId === u.id ? "Saving..." : "Save User"}
                            </button>
                          </td>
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