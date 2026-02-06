import type { ReactElement } from "react";
import { ActivitySquare, ClipboardCheck, FileClock, LogOut, Megaphone, QrCode } from "lucide-react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/app/auth-context";

const navItems = [
  {
    to: "/scan",
    label: "Scan",
    icon: QrCode
  },
  {
    to: "/audit",
    label: "Audit",
    icon: FileClock
  },
  {
    to: "/feed",
    label: "Feed",
    icon: Megaphone
  }
];

export function AppShell(): ReactElement {
  const { session, logout } = useAuth();
  const navigate = useNavigate();

  async function handleLogout(): Promise<void> {
    await logout();
    navigate("/login", { replace: true });
  }

  return (
    <div className="relative min-h-screen overflow-hidden pb-12">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_14%_8%,rgba(255,136,26,0.2),transparent_32%),radial-gradient(circle_at_87%_10%,rgba(40,108,210,0.12),transparent_28%)]" />

      <header className="sticky top-0 z-20 border-b border-zinc-900/15 bg-zinc-950/95 text-zinc-100 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-4 py-4">
          <div className="flex items-center gap-3">
            <div className="grid h-11 w-11 place-items-center rounded-xl border border-white/20 bg-gradient-to-br from-amber-300 to-orange-500 text-zinc-950 shadow-sm">
              <ActivitySquare className="h-5 w-5" />
            </div>
            <div>
              <p className="ui-kicker text-zinc-400">Connected Worker</p>
              <p className="text-sm font-semibold tracking-wide text-zinc-100">R1 Pilot Console</p>
            </div>
          </div>

          <nav className="hidden items-center gap-1 rounded-full border border-white/15 bg-white/5 p-1 md:flex">
            {navItems.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) =>
                  [
                    "flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition",
                    isActive
                      ? "bg-amber-400 text-zinc-950"
                      : "text-zinc-200 hover:bg-white/10 hover:text-white"
                  ].join(" ")
                }
              >
                <Icon className="h-4 w-4" />
                {label}
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <Badge variant="secondary" className="hidden rounded-full border border-white/20 bg-white/10 px-3 py-1 font-mono text-[11px] text-zinc-100 md:inline-flex">
              {session?.user.role ?? "unknown"}
            </Badge>
            <Button variant="outline" className="gap-2 rounded-full border-white/30 bg-white/5 text-zinc-100 hover:bg-white/15" onClick={handleLogout}>
              <LogOut className="h-4 w-4" />
              Logout
            </Button>
          </div>
        </div>
        <div className="mx-auto flex w-full max-w-6xl gap-2 px-4 pb-3 md:hidden">
          {navItems.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                [
                  "flex flex-1 items-center justify-center gap-2 rounded-full border px-3 py-2 text-sm font-medium transition",
                  isActive
                    ? "border-amber-300 bg-amber-300 text-zinc-950"
                    : "border-white/20 bg-white/8 text-zinc-100 hover:bg-white/15"
                ].join(" ")
              }
            >
              <Icon className="h-4 w-4" />
              {label}
            </NavLink>
          ))}
        </div>
      </header>

      <main className="mx-auto mt-6 w-full max-w-6xl px-4">
        <div className="ui-surface mb-6 flex flex-col justify-between gap-3 px-4 py-3 md:flex-row md:items-center">
          <div>
            <p className="text-base font-semibold text-zinc-950">{session?.user.displayName ?? "Signed In"}</p>
            <p className="text-xs text-zinc-600">{session?.user.email}</p>
          </div>
          <div className="flex items-center gap-2 text-xs text-zinc-700">
            <ClipboardCheck className="h-4 w-4" />
            Scope: {session?.user.scopes.map((scope) => `${scope.scopeType}:${scope.scopeValue}`).join(", ")}
          </div>
        </div>
        <Outlet />
      </main>
    </div>
  );
}
