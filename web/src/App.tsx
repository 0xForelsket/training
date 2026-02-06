import { Suspense, lazy, type ReactElement } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider } from "@/app/auth-context";
import { ProtectedRoute } from "@/app/protected-route";
import { AppShell } from "@/components/layout/app-shell";
import { Toaster } from "@/components/ui/sonner";

const LoginPage = lazy(async () => ({
  default: (await import("@/features/auth/login-page")).LoginPage
}));

const ScanPage = lazy(async () => ({
  default: (await import("@/features/scan/scan-page")).ScanPage
}));

const InstructionPage = lazy(async () => ({
  default: (await import("@/features/instructions/instruction-page")).InstructionPage
}));

const AuditPage = lazy(async () => ({
  default: (await import("@/features/audit/audit-page")).AuditPage
}));

const FeedPage = lazy(async () => ({
  default: (await import("@/features/feed/feed-page")).FeedPage
}));

const NotFoundPage = lazy(async () => ({
  default: (await import("@/pages/not-found-page")).NotFoundPage
}));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: false
    }
  }
});

export default function App(): ReactElement {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AuthProvider>
          <Suspense fallback={<div className="px-6 py-10 text-sm text-zinc-700">Loading interface...</div>}>
            <Routes>
              <Route path="/login" element={<LoginPage />} />

              <Route element={<ProtectedRoute />}>
                <Route element={<AppShell />}>
                  <Route index element={<Navigate to="/scan" replace />} />
                  <Route path="/scan" element={<ScanPage />} />
                  <Route path="/instructions/:instructionId" element={<InstructionPage />} />
                  <Route path="/audit" element={<AuditPage />} />
                  <Route path="/feed" element={<FeedPage />} />
                </Route>
              </Route>

              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </Suspense>
          <Toaster richColors position="top-right" />
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
