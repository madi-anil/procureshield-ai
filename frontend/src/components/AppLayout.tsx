import { useEffect, useState, type ReactNode } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import {
  ShieldCheck,
  LayoutDashboard,
  Boxes,
  BookmarkCheck,
  ShoppingCart,
  FileSpreadsheet,
  Bell,
  Shield,
  LogOut,
  Menu,
  X,
  Sun,
  Moon,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";

interface AppLayoutProps {
  children: ReactNode;
}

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

const navItems = [
  { to: "/dashboard", label: "Dashboard & Budget", icon: LayoutDashboard },
  { to: "/catalog", label: "Vendor Catalog", icon: Boxes },
  { to: "/shortlist", label: "Vendor Shortlist", icon: BookmarkCheck },
  { to: "/cart", label: "Requisition Cart", icon: ShoppingCart },
  { to: "/orders", label: "Purchase Orders", icon: FileSpreadsheet },
  { to: "/notifications", label: "Notifications", icon: Bell },
];

export function AppLayout({ children }: AppLayoutProps) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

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

  const visibleNavItems =
    user?.role === "ROLE_PROCUREMENT_ADMIN"
      ? [...navItems, { to: "/admin", label: "Admin Console", icon: Shield }]
      : navItems;

  function handleLogout() {
    logout();
    navigate("/login", { replace: true });
  }

  return (
    <div
      className="min-h-screen flex flex-col transition-colors"
      style={{ backgroundColor: "var(--ps-bg)", color: "var(--ps-text)" }}
    >
      <header
        className="sticky top-0 z-20 border-b px-4 sm:px-6 h-16 flex items-center justify-between gap-3"
        style={{
          backgroundColor: "var(--ps-surface)",
          borderColor: "var(--ps-border)",
          color: "var(--ps-text)",
        }}
      >
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label="Toggle navigation menu"
            className="ps-hover-surface md:hidden p-2 rounded-lg cursor-pointer"
            style={{ color: "var(--ps-text-muted)" }}
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>

          <div
            className="h-9 w-9 rounded-lg text-white flex items-center justify-center shrink-0"
            style={{ backgroundColor: "var(--ps-accent)" }}
          >
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <span className="text-base font-bold">ProcureShield AI</span>
            <span
              className="ps-accent-pill hidden sm:inline-block ml-2 text-xs font-semibold px-2 py-0.5 rounded-full"
            >
              Catalog &amp; Risk
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          <div
            className="hidden lg:flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border"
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
                    active ? "scale-125 ring-2 ring-offset-1 ring-slate-500" : "opacity-80 hover:opacity-100"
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
            className="ps-hover-surface inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer"
            style={{
              backgroundColor: "var(--ps-surface)",
              borderColor: "var(--ps-border)",
              color: "var(--ps-text)",
            }}
          >
            {themeMode === "dark" ? (
              <>
                <Sun className="h-4 w-4 text-amber-400" />
                <span className="hidden sm:inline">Light</span>
              </>
            ) : (
              <>
                <Moon className="h-4 w-4" style={{ color: "var(--ps-text)" }} />
                <span className="hidden sm:inline">Dark</span>
              </>
            )}
          </button>

          <div className="text-right hidden sm:block">
            <p className="text-sm font-medium">{user?.fullName ?? "Authenticated User"}</p>
            <p className="text-xs" style={{ color: "var(--ps-text-muted)" }}>
              {user?.role ?? ""}
            </p>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className="ps-hover-surface inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors cursor-pointer"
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

      <div className="flex-1 flex">
        <aside
          className="hidden md:flex md:w-60 md:flex-col border-r p-4"
          style={{
            backgroundColor: "var(--ps-surface)",
            borderColor: "var(--ps-border)",
            color: "var(--ps-text)",
          }}
        >
          <nav className="space-y-1">
            {visibleNavItems.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                    isActive ? "ps-accent-pill" : "ps-hover-surface"
                  }`
                }
                style={({ isActive }) =>
                  isActive ? undefined : { color: "var(--ps-text-muted)" }
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{label}</span>
              </NavLink>
            ))}
          </nav>
        </aside>

        {mobileMenuOpen && (
          <div className="md:hidden fixed inset-0 z-30 flex">
            <div
              className="w-64 border-r p-4 shadow-lg"
              style={{
                backgroundColor: "var(--ps-surface)",
                borderColor: "var(--ps-border)",
                color: "var(--ps-text)",
              }}
            >
              <nav className="space-y-1">
                {visibleNavItems.map(({ to, label, icon: Icon }) => (
                  <NavLink
                    key={to}
                    to={to}
                    onClick={() => setMobileMenuOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                        isActive ? "ps-accent-pill" : "ps-hover-surface"
                      }`
                    }
                    style={({ isActive }) =>
                      isActive ? undefined : { color: "var(--ps-text-muted)" }
                    }
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{label}</span>
                  </NavLink>
                ))}
              </nav>
            </div>
            <button
              type="button"
              aria-label="Close navigation menu"
              onClick={() => setMobileMenuOpen(false)}
              className="flex-1 bg-slate-900/30"
            />
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 max-w-6xl w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}