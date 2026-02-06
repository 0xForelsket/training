import { useState, type FormEvent, type ReactElement } from "react";
import { LockKeyhole, ShieldCheck, TimerReset, TriangleAlert } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/app/auth-context";
import { ApiRequestError, isApiRequestError } from "@/lib/api-error";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const demoUsers = [
  { label: "Operator (Line A)", email: "operator1@factory.local", secret: "1234" },
  { label: "Supervisor (Line A)", email: "supervisor1@factory.local", secret: "9999" },
  { label: "Operator (Line B)", email: "operator2@factory.local", secret: "2222" }
];

function renderErrorMessage(error: ApiRequestError | null): string {
  if (!error) {
    return "";
  }

  if (error.code === "ACCOUNT_LOCKED") {
    return "Account is temporarily locked after repeated failed attempts.";
  }

  if (error.code === "RATE_LIMITED") {
    const retry = error.retryAfterSeconds;
    return retry
      ? `Too many attempts. Try again in about ${retry} second${retry === 1 ? "" : "s"}.`
      : "Too many attempts. Please wait before trying again.";
  }

  if (error.code === "INVALID_CREDENTIALS") {
    return "Credentials are invalid. Re-check email and PIN/password.";
  }

  return error.message;
}

export function LoginPage(): ReactElement {
  const navigate = useNavigate();
  const { login } = useAuth();
  const [email, setEmail] = useState("operator1@factory.local");
  const [secret, setSecret] = useState("1234");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<ApiRequestError | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setLoading(true);
    setError(null);

    try {
      await login(email, secret);
      navigate("/scan", { replace: true });
    } catch (nextError) {
      if (isApiRequestError(nextError)) {
        setError(nextError);
      } else {
        setError(
          new ApiRequestError({
            status: 500,
            code: "UNKNOWN",
            message: "Unexpected login failure"
          })
        );
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="relative min-h-screen overflow-hidden px-4 py-10 md:py-14">
      <div className="mx-auto grid w-full max-w-6xl gap-8 lg:grid-cols-[1.1fr_0.9fr]">
        <section className="relative overflow-hidden rounded-3xl border border-zinc-900/15 bg-zinc-950 p-8 text-zinc-100 shadow-[0_24px_70px_-35px_rgb(0_0_0_/_0.8)] md:p-10">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_22%_15%,rgba(255,181,89,0.26),transparent_36%),radial-gradient(circle_at_82%_20%,rgba(58,138,243,0.22),transparent_30%)]" />
          <div className="relative space-y-7">
            <Badge className="rounded-full border border-white/30 bg-white/10 text-zinc-100">R1 Launch Console</Badge>
            <h1 className="text-balance text-4xl font-semibold leading-tight md:text-5xl">
              Shopfloor actions, signature traceability, and audit context in one console.
            </h1>
            <p className="max-w-xl text-sm leading-relaxed text-zinc-300 md:text-base">
              This interface is optimized for shared tablets and fast operator execution while preserving Part 11-style
              controls and accountability.
            </p>

            <div className="grid gap-3 sm:grid-cols-3">
              {demoUsers.map((demo) => (
                <button
                  key={demo.email}
                  type="button"
                  onClick={() => {
                    setEmail(demo.email);
                    setSecret(demo.secret);
                  }}
                  className="rounded-2xl border border-white/20 bg-white/8 p-3 text-left transition hover:-translate-y-0.5 hover:bg-white/15"
                >
                  <p className="ui-kicker text-zinc-300">Seed User</p>
                  <p className="mt-1 text-sm font-semibold text-zinc-100">{demo.label}</p>
                  <p className="mt-1 text-xs text-zinc-300">{demo.email}</p>
                </button>
              ))}
            </div>
          </div>
        </section>

        <Card className="ui-surface-strong border-zinc-900/15">
          <CardHeader className="space-y-2">
            <div className="flex items-center gap-2 text-zinc-500">
              <LockKeyhole className="h-4 w-4" />
              <span className="ui-kicker">Secure Authentication</span>
            </div>
            <CardTitle className="text-3xl text-zinc-950">Sign in</CardTitle>
            <CardDescription>Use pilot credentials to continue.</CardDescription>
          </CardHeader>
          <CardContent>
            <form className="space-y-5" onSubmit={handleSubmit}>
              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="operator1@factory.local"
                  autoComplete="username"
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="secret">PIN / Password</Label>
                <Input
                  id="secret"
                  type="password"
                  value={secret}
                  onChange={(event) => setSecret(event.target.value)}
                  placeholder="1234"
                  autoComplete="current-password"
                  required
                />
              </div>

              {error ? (
                <Alert variant={error.code === "INVALID_CREDENTIALS" ? "default" : "destructive"}>
                  {error.code === "RATE_LIMITED" ? <TimerReset /> : <TriangleAlert />}
                  <AlertTitle>{error.code}</AlertTitle>
                  <AlertDescription>{renderErrorMessage(error)}</AlertDescription>
                </Alert>
              ) : null}

              <Button className="h-10 w-full gap-2 text-sm" type="submit" disabled={loading}>
                <ShieldCheck className="h-4 w-4" />
                {loading ? "Signing in..." : "Sign in"}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
