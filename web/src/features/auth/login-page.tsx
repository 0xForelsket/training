import { useState, type FormEvent, type ReactElement } from "react";
import { ShieldCheck, TimerReset, TriangleAlert } from "lucide-react";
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
    <div className="relative min-h-screen overflow-hidden bg-[radial-gradient(circle_at_18%_10%,rgba(255,132,0,0.25),transparent_35%),radial-gradient(circle_at_90%_85%,rgba(7,99,214,0.18),transparent_34%),linear-gradient(180deg,#f6f4ee,#fafaf9)] px-4 py-12">
      <div className="mx-auto grid w-full max-w-6xl gap-8 lg:grid-cols-[1.05fr_0.95fr]">
        <section className="space-y-6 rounded-3xl border border-black/10 bg-white/70 p-8 shadow-xl backdrop-blur-sm">
          <Badge className="rounded-full border border-black/15 bg-white text-zinc-700">R1 Launch Console</Badge>
          <h1 className="text-balance text-4xl font-bold tracking-tight text-zinc-900 md:text-5xl">
            Compliance-first execution UI for the factory floor.
          </h1>
          <p className="max-w-xl text-base text-zinc-700">
            Operator and supervisor workflows run against live R1 APIs with auditability, signature re-authentication,
            and issue queue traceability.
          </p>

          <div className="grid gap-3 md:grid-cols-3">
            {demoUsers.map((demo) => (
              <button
                key={demo.email}
                type="button"
                onClick={() => {
                  setEmail(demo.email);
                  setSecret(demo.secret);
                }}
                className="group rounded-2xl border border-black/10 bg-zinc-50 p-3 text-left transition hover:-translate-y-0.5 hover:bg-white hover:shadow"
              >
                <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500">Seed User</p>
                <p className="mt-1 text-sm font-semibold text-zinc-900">{demo.label}</p>
                <p className="mt-1 text-xs text-zinc-600">{demo.email}</p>
              </button>
            ))}
          </div>
        </section>

        <Card className="border-black/15 bg-white/95 shadow-2xl">
          <CardHeader className="space-y-1">
            <CardTitle className="text-2xl text-zinc-900">Sign in</CardTitle>
            <CardDescription>Authenticate with your pilot credentials.</CardDescription>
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

              <Button className="w-full gap-2" type="submit" disabled={loading}>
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
