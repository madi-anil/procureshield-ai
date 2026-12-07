import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import { ShieldCheck, Mail, Lock, Eye, EyeOff, Loader2, AlertCircle, CheckCircle2, ArrowLeft } from "lucide-react";
import { apiClient } from "../api/apiClient";
import { useAuth } from "../context/AuthContext";

interface ApiErrorPayload {
  message?: string;
}

export function LoginPage() {
  const { login, isLoading } = useAuth();
  const navigate = useNavigate();

  const [mode, setMode] = useState<"login" | "forgot">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [forgotEmail, setForgotEmail] = useState("");
  const [sendingReset, setSendingReset] = useState(false);
  const [resetNotice, setResetNotice] = useState<string | null>(null);

  function validateLoginForm(): string | null {
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      return "Please enter your email address.";
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      return "Please enter a valid email address.";
    }
    if (!password) {
      return "Please enter your password.";
    }
    return null;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const validationMessage = validateLoginForm();
    if (validationMessage) {
      setFormError(validationMessage);
      return;
    }

    try {
      await login({
        email: email.trim(),
        password,
      });
      navigate("/dashboard", { replace: true });
    } catch (err) {
      if (axios.isAxiosError<ApiErrorPayload>(err)) {
        const backendMessage = err.response?.data?.message;
        if (err.response?.status === 401) {
          setFormError(backendMessage || "Invalid email or password.");
        } else if (err.response?.status === 400) {
          setFormError(backendMessage || "Please check your login details.");
        } else if (!err.response) {
          setFormError("Unable to reach the server. Make sure the backend is running on port 8080.");
        } else {
          setFormError(backendMessage || "Sign-in failed. Please try again.");
        }
      } else {
        setFormError("Something unexpected went wrong while signing in.");
      }
    }
  }

  async function handleForgotPasswordSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setResetNotice(null);

    const trimmedEmail = forgotEmail.trim();
    if (!trimmedEmail) {
      setFormError("Please enter your corporate email address.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setFormError("Please enter a valid email address.");
      return;
    }

    setSendingReset(true);
    try {
      const res = await apiClient.post<ApiErrorPayload>("/auth/forgot-password", {
        email: trimmedEmail,
      });
      setResetNotice(
        res.data?.message ||
          `Password reset instructions sent to ${trimmedEmail} if an active account exists.`
      );
    } catch (err) {
      if (axios.isAxiosError<ApiErrorPayload>(err) && err.response) {
        if (err.response.status === 404 || err.response.status === 501) {
          setResetNotice(
            `Reset request noted for ${trimmedEmail}. Contact your Procurement Admin if password reset mail is not enabled on this environment.`
          );
        } else {
          setFormError(err.response.data?.message || "Could not process password reset request.");
        }
      } else {
        setResetNotice(
          `Reset request noted for ${trimmedEmail}. Contact your Procurement Admin if the backend auth server is offline.`
        );
      }
    } finally {
      setSendingReset(false);
    }
  }

  return (
    <div
      className="min-h-screen flex items-center justify-center p-4 transition-colors"
      style={{ backgroundColor: "var(--ps-bg)", color: "var(--ps-text)" }}
    >
      <div
        className="w-full max-w-md rounded-2xl shadow-sm border p-8"
        style={{ backgroundColor: "var(--ps-surface)", borderColor: "var(--ps-border)" }}
      >
        <div className="flex items-center gap-3 mb-6">
          <div
            className="h-11 w-11 rounded-xl text-white flex items-center justify-center"
            style={{ backgroundColor: "var(--ps-accent)" }}
          >
            <ShieldCheck className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold">ProcureShield AI</h1>
            <p className="text-sm" style={{ color: "var(--ps-text-muted)" }}>
              Enterprise Procurement Portal
            </p>
          </div>
        </div>

        {mode === "login" ? (
          <>
            <h2 className="text-lg font-semibold mb-1">Sign in to your account</h2>
            <p className="text-sm mb-6" style={{ color: "var(--ps-text-muted)" }}>
              Enter your corporate credentials to access budgets, catalog, and requisitions.
            </p>

            {formError && (
              <div
                role="alert"
                className="mb-5 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 dark:border-red-900/60 dark:bg-red-950/50 p-3.5 text-sm text-red-700 dark:text-red-300"
              >
                <AlertCircle className="h-4 w-4 mt-0.5 shrink-0 text-red-600 dark:text-red-400" />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              <div>
                <label htmlFor="login-email" className="block text-sm font-medium mb-1">
                  Email Address
                </label>
                <div className="relative">
                  <Mail
                    className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2"
                    style={{ color: "var(--ps-text-muted)" }}
                  />
                  <input
                    id="login-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@procureshield.com"
                    className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border focus:outline-none focus:ring-2"
                    style={{
                      backgroundColor: "var(--ps-surface-subtle)",
                      borderColor: "var(--ps-border)",
                      color: "var(--ps-text)",
                    }}
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="login-password" className="block text-sm font-medium">
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setFormError(null);
                      setResetNotice(null);
                      setForgotEmail(email.trim());
                      setMode("forgot");
                    }}
                    className="text-xs font-medium hover:underline cursor-pointer"
                    style={{ color: "var(--ps-accent-text)" }}
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <Lock
                    className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2"
                    style={{ color: "var(--ps-text-muted)" }}
                  />
                  <input
                    id="login-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className="w-full pl-9 pr-10 py-2 text-sm rounded-lg border focus:outline-none focus:ring-2"
                    style={{
                      backgroundColor: "var(--ps-surface-subtle)",
                      borderColor: "var(--ps-border)",
                      color: "var(--ps-text)",
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer"
                    style={{ color: "var(--ps-text-muted)" }}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="ps-accent-btn w-full mt-2 inline-flex items-center justify-center gap-2 rounded-lg font-medium text-sm py-2.5 px-4 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isLoading && <Loader2 className="h-4 w-4 animate-spin" />}
                {isLoading ? "Signing in..." : "Sign In"}
              </button>
            </form>
          </>
        ) : (
          <>
            <h2 className="text-lg font-semibold mb-1">Forgot password</h2>
            <p className="text-sm mb-6" style={{ color: "var(--ps-text-muted)" }}>
              Enter your corporate email address to request a password reset.
            </p>

            {formError && (
              <div
                role="alert"
                className="mb-5 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 dark:border-red-900/60 dark:bg-red-950/50 p-3.5 text-sm text-red-700 dark:text-red-300"
              >
                <AlertCircle className="h-4 w-4 mt-0.5 shrink-0 text-red-600 dark:text-red-400" />
                <span>{formError}</span>
              </div>
            )}

            {resetNotice && (
              <div
                role="status"
                className="mb-5 flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 dark:border-emerald-900/60 dark:bg-emerald-950/50 p-3.5 text-sm text-emerald-800 dark:text-emerald-200"
              >
                <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>{resetNotice}</span>
              </div>
            )}

            <form onSubmit={handleForgotPasswordSubmit} noValidate className="space-y-4">
              <div>
                <label htmlFor="forgot-email" className="block text-sm font-medium mb-1">
                  Corporate Email Address
                </label>
                <div className="relative">
                  <Mail
                    className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2"
                    style={{ color: "var(--ps-text-muted)" }}
                  />
                  <input
                    id="forgot-email"
                    type="email"
                    autoComplete="email"
                    value={forgotEmail}
                    onChange={(e) => setForgotEmail(e.target.value)}
                    placeholder="name@procureshield.com"
                    className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border focus:outline-none focus:ring-2"
                    style={{
                      backgroundColor: "var(--ps-surface-subtle)",
                      borderColor: "var(--ps-border)",
                      color: "var(--ps-text)",
                    }}
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={sendingReset}
                className="ps-accent-btn w-full inline-flex items-center justify-center gap-2 rounded-lg font-medium text-sm py-2.5 px-4 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {sendingReset && <Loader2 className="h-4 w-4 animate-spin" />}
                {sendingReset ? "Sending request..." : "Send Reset Instructions"}
              </button>

              <button
                type="button"
                onClick={() => {
                  setFormError(null);
                  setResetNotice(null);
                  setMode("login");
                }}
                className="ps-hover-surface w-full inline-flex items-center justify-center gap-2 rounded-lg border font-medium text-sm py-2.5 px-4 transition-colors cursor-pointer"
                style={{
                  backgroundColor: "var(--ps-surface)",
                  borderColor: "var(--ps-border)",
                  color: "var(--ps-text)",
                }}
              >
                <ArrowLeft className="h-4 w-4" />
                <span>Back to Sign In</span>
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}