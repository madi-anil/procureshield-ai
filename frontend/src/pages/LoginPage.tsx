import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

export function LoginPage() {
  const { login, isLoading } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMessage(null);

    if (!email.trim() || !password) {
      setErrorMessage("Please enter both your email address and password.");
      return;
    }

    try {
      await login({ email: email.trim(), password });
      navigate("/dashboard", { replace: true });
    } catch {
      setErrorMessage("Sign-in failed. Check your credentials and try again.");
    }
  }

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-2">
      {/* Left 50%: Dark Brand & Value Description Panel */}
      <section className="bg-[#07091a] text-white flex flex-col justify-between p-8 sm:p-12 lg:p-16">
        <div>
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-indigo-600 flex items-center justify-center font-bold text-lg">
              P
            </div>
            <div>
              <div className="text-lg font-semibold tracking-tight">
                ProcureShield AI
              </div>
              <div className="text-xs uppercase tracking-widest text-indigo-300/80">
                Procurement &amp; SLA Risk
              </div>
            </div>
          </div>

          <div className="mt-14 max-w-xl">
            <span className="inline-block rounded-full border border-indigo-400/30 bg-indigo-500/10 px-3.5 py-1 text-xs font-medium text-indigo-200">
              AI contract auditing &amp; budget governance
            </span>

            <h1 className="mt-6 text-4xl sm:text-5xl font-bold tracking-tight leading-tight">
              A clearer risk check for every vendor contract.
            </h1>

            <p className="mt-4 text-base text-slate-300 leading-relaxed">
              Review SaaS SLA compliance, inspect risk scorecards, track
              department budgets, and manage purchase orders from one workspace.
            </p>
          </div>
        </div>

        <div className="mt-12 pt-6 border-t border-white/10 text-sm text-emerald-300 flex items-center gap-2">
          <span>Protected with JWT authentication and role-based access control.</span>
        </div>
      </section>

      {/* Right 50%: Light Login Credentials Panel */}
      <section className="bg-slate-50 text-slate-900 flex items-center justify-center p-8 sm:p-12 lg:p-16">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-8 shadow-sm">
          <h2 className="text-2xl font-bold text-slate-900">Sign in</h2>
          <p className="mt-1 text-sm text-slate-500">
            Enter your ProcureShield AI account credentials to continue.
          </p>

          {errorMessage && (
            <div
              role="alert"
              className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
            >
              {errorMessage}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
            <div>
              <label
                htmlFor="login-email"
                className="block text-sm font-medium text-slate-700"
              >
                Email address
              </label>
              <input
                id="login-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@procureshield.com"
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-sm font-medium text-slate-700"
              >
                Password
              </label>
              <input
                id="login-password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="w-full rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60 transition"
            >
              {isLoading ? "Signing in..." : "Sign In"}
            </button>
          </form>

          <p className="mt-6 text-sm text-slate-600">
            New employee?{" "}
            <Link
              to="/register"
              className="font-medium text-indigo-600 hover:text-indigo-700"
            >
              Create an account
            </Link>
          </p>
        </div>
      </section>
    </div>
  );
}