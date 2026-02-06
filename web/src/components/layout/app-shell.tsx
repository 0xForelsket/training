import type { ReactElement } from "react";
import { ActivitySquare, ClipboardCheck, FileClock, LogOut, QrCode } from "lucide-react";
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
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_15%_20%,rgba(255,122,0,0.18),transparent_36%),radial-gradient(circle_at_85%_2%,rgba(22,126,251,0.13),transparent_28%)]" />
      <header className="sticky top-0 z-20 border-b border-black/10 bg-white/75 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-4 py-4">
          <div className="flex items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-xl border border-black/15 bg-gradient-to-br from-orange-500 to-amber-300 text-black shadow-sm">
              <ActivitySquare className="h-5 w-5" />
            </div>
            <div>
              <p className="font-mono text-xs uppercase tracking-[0.2em] text-zinc-500">Connected Worker</p>
              <p className="text-sm font-semibold text-zinc-900">R1 Pilot Console</p>
            </div>
          </div>

          <nav className="hidden items-center gap-1 rounded-full border border-black/10 bg-white/80 p-1 md:flex">
            {navItems.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) =>
                  [
                    "flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition",
                    isActive ? "bg-zinc-900 text-white" : "text-zinc-700 hover:bg-zinc-100"
                  ].join(" ")
                }
              >
                <Icon className="h-4 w-4" />
                {label}
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <Badge variant="secondary" className="hidden rounded-full px-3 py-1 font-mono text-xs md:inline-flex">
              {session?.user.role ?? "unknown"}
            </Badge>
            <Button variant="outline" className="gap-2 rounded-full" onClick={handleLogout}>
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
                    ? "border-zinc-900 bg-zinc-900 text-white"
                    : "border-black/10 bg-white text-zinc-700 hover:bg-zinc-100"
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
        <div className="mb-5 flex items-center justify-between gap-2 rounded-2xl border border-black/10 bg-white/80 px-4 py-3 shadow-sm">
          <div>
            <p className="text-sm font-semibold text-zinc-900">{session?.user.displayName ?? "Signed In"}</p>
            <p className="text-xs text-zinc-600">{session?.user.email}</p>
          </div>
          <div className="flex items-center gap-2 text-xs text-zinc-600">
            <ClipboardCheck className="h-4 w-4" />
            Scope: {session?.user.scopes.map((scope) => `${scope.scopeType}:${scope.scopeValue}`).join(", ")}
          </div>
        </div>
        <Outlet />
      </main>
    </div>
  );
}
