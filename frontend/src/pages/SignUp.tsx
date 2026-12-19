import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import AuthLayout from "../components/AuthLayout";
import { ErrorBanner, SuccessBanner, Spinner } from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { errorMessage } from "../lib/api";
import { ROLE_LABELS, ROLES, type Role } from "../lib/types";

export default function SignUp() {
  const { profile, loading, signUp, configured } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const roleParam = searchParams.get("role");
  const schoolParam = searchParams.get("school") ?? "";

  const initialRole: Role = ROLES.includes(roleParam as Role) ? (roleParam as Role) : "student";
  const [role, setRole] = useState<Role>(initialRole);
  const [fullName, setFullName] = useState("");
  const [schoolCode, setSchoolCode] = useState(schoolParam.toUpperCase());
  const [className, setClassName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [needsConfirmation, setNeedsConfirmation] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  if (!loading && profile) return <Navigate to="/app" replace />;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);

    if (fullName.trim().length < 2) {
      setError("Enter your full name.");
      return;
    }
    if (!schoolCode.trim()) {
      setError("Enter your school code.");
      return;
    }
    if (!email.trim()) {
      setError("Enter your email.");
      return;
    }
    if (password.length < 6) {
      setError("Use a password with at least 6 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("The two passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      const result = await signUp({
        email,
        password,
        fullName,
        role,
        schoolCode,
        className: role === "student" ? className || "General" : undefined,
      });
      if (result.needsConfirmation) {
        setNeedsConfirmation(true);
      } else {
        navigate("/app", { replace: true });
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout title="Create account" subtitle="Join your school workspace with the school code.">
      {needsConfirmation ? (
        <div className="space-y-4">
          <SuccessBanner message="Account created. Check your email to confirm the address, then sign in." />
          <Link to={`/signin?role=${role}`} className="btn-gold w-full">
            Go to sign in
          </Link>
        </div>
      ) : (
        <form onSubmit={(event) => void handleSubmit(event)} className="space-y-4">
          {!configured ? (
            <ErrorBanner message="Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to frontend/.env, then restart the dev server." />
          ) : null}

          <div>
            <label htmlFor="signup-role" className="label">
              Role
            </label>
            <select
              id="signup-role"
              className="input"
              value={role}
              onChange={(event) => setRole(event.target.value as Role)}
            >
              {ROLES.map((item) => (
                <option key={item} value={item}>
                  {ROLE_LABELS[item]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="signup-name" className="label">
              Full name
            </label>
            <input
              id="signup-name"
              className="input"
              autoComplete="name"
              placeholder="Your full name"
              value={fullName}
              maxLength={120}
              onChange={(event) => setFullName(event.target.value)}
            />
          </div>

          <div>
            <label htmlFor="signup-school" className="label">
              School code
            </label>
            <input
              id="signup-school"
              className="input font-mono uppercase tracking-widest"
              placeholder="Example: A1B2C3D4"
              value={schoolCode}
              maxLength={32}
              onChange={(event) => setSchoolCode(event.target.value.toUpperCase())}
            />
            <p className="mt-1.5 text-xs text-navy-700">
              Do not have one?{" "}
              <Link to="/register-school" className="font-bold text-navy-900 underline decoration-gold-500 decoration-2 underline-offset-2">
                Register a school
              </Link>
              .
            </p>
          </div>

          {role === "student" ? (
            <div>
              <label htmlFor="signup-class" className="label">
                Class name
              </label>
              <input
                id="signup-class"
                className="input"
                placeholder="Example: Grade 8A"
                value={className}
                maxLength={60}
                onChange={(event) => setClassName(event.target.value)}
              />
              <p className="mt-1.5 text-xs text-navy-700">Your class chat uses this class name. Leave empty to use "General".</p>
            </div>
          ) : null}

          <div>
            <label htmlFor="signup-email" className="label">
              Email
            </label>
            <input
              id="signup-email"
              type="email"
              autoComplete="email"
              className="input"
              placeholder="you@example.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="signup-password" className="label">
                Password
              </label>
              <input
                id="signup-password"
                type="password"
                autoComplete="new-password"
                className="input"
                placeholder="At least 6 characters"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </div>
            <div>
              <label htmlFor="signup-confirm" className="label">
                Confirm password
              </label>
              <input
                id="signup-confirm"
                type="password"
                autoComplete="new-password"
                className="input"
                placeholder="Repeat password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
              />
            </div>
          </div>

          {error ? <ErrorBanner message={error} /> : null}

          <button type="submit" className="btn-gold w-full" disabled={submitting || !configured}>
            {submitting ? (
              <>
                <Spinner className="h-4 w-4" /> Creating account...
              </>
            ) : (
              "Create account"
            )}
          </button>

          <div className="border-t border-navy-100 pt-4 text-sm">
            <Link to="/signin" className="font-bold text-navy-800 underline decoration-gold-500 decoration-2 underline-offset-2 hover:text-navy-950">
              Already have an account? Sign in
            </Link>
          </div>
        </form>
      )}
    </AuthLayout>
  );
}
