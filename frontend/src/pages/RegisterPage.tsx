import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import axios from "axios";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import { apiClient } from "../api/apiClient";
import { useAuth } from "../context/AuthContext";

interface PublicDepartment {
  id: number;
  name: string;
  costCenterCode: string;
}

interface ApiErrorPayload {
  message?: string;
}

const BLOCKED_PERSONAL_DOMAINS = new Set([
  "gmail.com",
  "yahoo.com",
  "outlook.com",
  "hotmail.com",
  "icloud.com",
  "proton.me",
]);

function getCorporateEmailError(email: string): string | null {
  const trimmed = email.trim().toLowerCase();
  const atIndex = trimmed.lastIndexOf("@");
  if (atIndex <= 0 || atIndex === trimmed.length - 1) {
    return null;
  }
  const domain = trimmed.slice(atIndex + 1);
  if (BLOCKED_PERSONAL_DOMAINS.has(domain)) {
    return "Please register using your official corporate email address";
  }
  return null;
}

export function RegisterPage() {
  const navigate = useNavigate();
  const { register, isLoading } = useAuth();

  const [departments, setDepartments] = useState<PublicDepartment[]>([]);
  const [loadingDepts, setLoadingDepts] = useState(true);
  const [deptError, setDeptError] = useState<string | null>(null);

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [departmentId, setDepartmentId] = useState<string>("");

  const [submitError, setSubmitError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function fetchPublicDepartments() {
      setLoadingDepts(true);
      setDeptError(null);
      try {
        const res = await apiClient.get<PublicDepartment[]>("/departments/public");
        if (!active) return;
        const list = res.data ?? [];
        setDepartments(list);
        if (list.length > 0) {
          setDepartmentId(String(list[0].id));
        }
      } catch (err) {
        if (!active) return;
        if (axios.isAxiosError<ApiErrorPayload>(err)) {
          setDeptError(
            err.response?.data?.message || "Failed to load company departments."
          );
        } else {
          setDeptError("Unable to load company departments.");
        }
      } finally {
        if (active) {
          setLoadingDepts(false);
        }
      }
    }

    fetchPublicDepartments();
    return () => {
      active = false;
    };
  }, []);

  const emailDomainError = getCorporateEmailError(email);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitError(null);
    setSuccessMessage(null);

    if (emailDomainError) {
      setSubmitError(emailDomainError);
      return;
    }

    const parsedDeptId = Number(departmentId);
    if (!parsedDeptId || parsedDeptId <= 0) {
      setSubmitError("Please select a department.");
      return;
    }

    try {
      const created = await register({
        fullName: fullName.trim(),
        email: email.trim().toLowerCase(),
        password,
        departmentId: parsedDeptId,
      });
      setSuccessMessage(
        `Access request submitted for ${created.email} (baseline ${created.role}). Pending Procurement Admin approval before login is enabled.`
      );
      setTimeout(() => navigate("/login"), 2000);
    } catch (err) {
      if (axios.isAxiosError<ApiErrorPayload>(err)) {
        setSubmitError(
          err.response?.data?.message ||
            "Registration failed. Please verify your corporate email and password policy."
        );
      } else {
        setSubmitError("Unexpected error during registration.");
      }
    }
  }

  return (
    <div
      className="min-h-screen flex items-center justify-center p-4 transition-colors"
      style={{ backgroundColor: "var(--ps-bg)", color: "var(--ps-text)" }}
    >
      <div
        className="w-full max-w-md rounded-2xl border p-6 shadow-xs space-y-5"
        style={{ backgroundColor: "var(--ps-surface)", borderColor: "var(--ps-border)" }}
      >
        <div>
          <h1 className="text-xl font-bold">Request Employee Access</h1>
          <p className="text-xs mt-1" style={{ color: "var(--ps-text-muted)" }}>
            Submitted requests start with baseline{" "}
            <span className="font-semibold" style={{ color: "var(--ps-text)" }}>
              ROLE_EMPLOYEE
            </span>{" "}
            and remain{" "}
            <span className="font-semibold" style={{ color: "var(--ps-text)" }}>
              pending admin approval
            </span>{" "}
            until a{" "}
            <span className="font-semibold" style={{ color: "var(--ps-text)" }}>
              ROLE_PROCUREMENT_ADMIN
            </span>{" "}
            activates the account.
          </p>
        </div>

        {deptError && (
          <div
            role="alert"
            className="rounded-lg border border-amber-200 bg-amber-50 dark:border-amber-900/60 dark:bg-amber-950/50 p-3 text-xs text-amber-800 dark:text-amber-300 flex items-center gap-2"
          >
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{deptError}</span>
          </div>
        )}

        {submitError && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 dark:border-red-900/60 dark:bg-red-950/50 p-3 text-xs text-red-700 dark:text-red-300 flex items-center gap-2"
          >
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{submitError}</span>
          </div>
        )}

        {successMessage && (
          <div
            role="status"
            className="rounded-lg border border-emerald-200 bg-emerald-50 dark:border-emerald-900/60 dark:bg-emerald-950/50 p-3 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>{successMessage}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">Full Name</label>
            <input
              type="text"
              required
              maxLength={100}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g., Kanya Sharma"
              className="w-full px-3 py-2 text-sm rounded-lg border focus:outline-none focus:ring-2"
              style={{
                backgroundColor: "var(--ps-surface-subtle)",
                borderColor: "var(--ps-border)",
                color: "var(--ps-text)",
              }}
            />
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Corporate Email</label>
            <input
              type="email"
              required
              maxLength={120}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name.dept@procureshield.com"
              className={`w-full px-3 py-2 text-sm rounded-lg border focus:outline-none focus:ring-2 ${
                emailDomainError ? "border-red-400" : ""
              }`}
              style={{
                backgroundColor: "var(--ps-surface-subtle)",
                borderColor: emailDomainError ? undefined : "var(--ps-border)",
                color: "var(--ps-text)",
              }}
            />
            {emailDomainError && (
              <p className="mt-1 text-xs text-red-600 dark:text-red-400">{emailDomainError}</p>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Department</label>
            <select
              required
              disabled={loadingDepts || departments.length === 0}
              value={departmentId}
              onChange={(e) => setDepartmentId(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border focus:outline-none focus:ring-2 disabled:opacity-60"
              style={{
                backgroundColor: "var(--ps-surface-subtle)",
                borderColor: "var(--ps-border)",
                color: "var(--ps-text)",
              }}
            >
              {loadingDepts ? (
                <option value="">Loading departments...</option>
              ) : (
                departments.map((dept) => (
                  <option key={dept.id} value={dept.id}>
                    {dept.name} ({dept.costCenterCode})
                  </option>
                ))
              )}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Password</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 8 chars, upper, lower, digit & special char"
              className="w-full px-3 py-2 text-sm rounded-lg border focus:outline-none focus:ring-2"
              style={{
                backgroundColor: "var(--ps-surface-subtle)",
                borderColor: "var(--ps-border)",
                color: "var(--ps-text)",
              }}
            />
          </div>

          <button
            type="submit"
            disabled={isLoading || loadingDepts || Boolean(emailDomainError)}
            className="ps-accent-btn w-full inline-flex items-center justify-center gap-2 rounded-lg text-sm font-medium py-2.5 px-4 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isLoading && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>{isLoading ? "Submitting Request..." : "Submit Access Request"}</span>
          </button>
        </form>

        <p className="text-xs text-center" style={{ color: "var(--ps-text-muted)" }}>
          Already approved?{" "}
          <Link
            to="/login"
            className="hover:underline font-medium"
            style={{ color: "var(--ps-accent-text)" }}
          >
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}