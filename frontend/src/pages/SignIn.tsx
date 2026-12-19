import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import AuthLayout from "../components/AuthLayout";
import { ErrorBanner, Spinner } from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { errorMessage } from "../lib/api";
import { ROLE_DESCRIPTIONS, ROLE_LABELS, ROLES, type Role } from "../lib/types";

export default function SignIn() {
  const { profile, loading, signIn, configured } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const roleParam = searchParams.get("role");
  const initialRole: Role = ROLES.includes(roleParam as Role) ? (roleParam as Role) : "student";

  const [role, setRole] = useState<Role>(initialRole);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!loading && profile) return <Navigate to="/app" replace />;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError("Enter your email and password.");
      return;
    }
    setSubmitting(true);
    try {
      await signIn(email, password, role);
      navigate("/app", { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout title="Sign in" subtitle="Choose your role, then enter your account details.">
      <form onSubmit={(event) => void handleSubmit(event)} className="space-y-4">
        {!configured ? (
          <ErrorBanner message="Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to frontend/.env, then restart the dev server." />
        ) : null}

        <fieldset>
          <legend className="label">Select your role</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {ROLES.map((item) => {
              const active = item === role;
              return (
                <button
                  key={item}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setRole(item)}
                  className={`min-h-[46px] rounded-xl border px-3 py-2 text-sm font-bold transition-colors ${
                    active
                      ? "border-navy-900 bg-navy-900 text-white shadow-sm"
                      : "border-navy-200 bg-white text-navy-900 hover:border-gold-500 hover:bg-gold-300/20"
                  }`}
                >
                  {ROLE_LABELS[item]}
                </button>
              );
            })}
          </div>
          <p className="mt-2 rounded-lg bg-navy-50 px-3 py-2 text-xs text-navy-700">{ROLE_DESCRIPTIONS[role]}</p>
        </fieldset>

        <div>
          <label htmlFor="signin-email" className="label">
            Email
          </label>
          <input
            id="signin-email"
            type="email"
            autoComplete="email"
            className="input"
            placeholder="you@example.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </div>

        <div>
          <label htmlFor="signin-password" className="label">
            Password
          </label>
          <input
            id="signin-password"
            type="password"
            autoComplete="current-password"
            className="input"
            placeholder="Your password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </div>

        {error ? <ErrorBanner message={error} /> : null}

        <button type="submit" className="btn-gold w-full" disabled={submitting || !configured}>
          {submitting ? (
            <>
              <Spinner className="h-4 w-4" /> Signing in...
            </>
          ) : (
            `Sign in as ${ROLE_LABELS[role]}`
          )}
        </button>

        <div className="flex flex-col gap-2 border-t border-navy-100 pt-4 text-sm">
          <Link to="/signup" className="font-bold text-navy-800 underline decoration-gold-500 decoration-2 underline-offset-2 hover:text-navy-950">
            New here? Create an account
          </Link>
          <Link to="/register-school" className="font-bold text-navy-800 underline decoration-gold-500 decoration-2 underline-offset-2 hover:text-navy-950">
            Register a new school
          </Link>
        </div>
      </form>
    </AuthLayout>
  );
}
