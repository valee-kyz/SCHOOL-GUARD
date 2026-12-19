import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import AuthLayout from "../components/AuthLayout";
import { CopyButton, ErrorBanner, Spinner } from "../components/ui";
import { apiFetch, errorMessage } from "../lib/api";
import type { School } from "../lib/types";

export default function RegisterSchool() {
  const [name, setName] = useState("");
  const [securityCode, setSecurityCode] = useState("");
  const [school, setSchool] = useState<School | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (name.trim().length < 2) {
      setError("Enter the full school name.");
      return;
    }
    if (!securityCode.trim()) {
      setError("Enter the school registration security code.");
      return;
    }
    setSubmitting(true);
    try {
      const result = await apiFetch<{ school: School }>("/schools/register", {
        method: "POST",
        auth: false,
        body: { name: name.trim(), security_code: securityCode.trim() },
      });
      setSchool(result.school);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout title="Register a school" subtitle="Create a school workspace and get its school code.">
      {school ? (
        <div className="space-y-4">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-900">
            {school.name} is registered.
          </div>

          <div className="rounded-2xl bg-navy-900 p-5 text-center text-white">
            <p className="text-xs font-bold uppercase tracking-widest text-gold-300">School code</p>
            <p className="mt-2 select-all font-mono text-3xl font-black tracking-[0.2em] text-gold-400">{school.school_code}</p>
            <p className="mt-2 text-xs text-navy-100/80">Share this code with students, parents, teachers, and staff.</p>
            <div className="mt-3 flex justify-center">
              <CopyButton value={school.school_code} label="Copy school code" />
            </div>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <Link to={`/signup?role=principal&school=${encodeURIComponent(school.school_code)}`} className="btn-gold flex-1">
              Create principal account
            </Link>
            <Link to="/signin" className="btn-secondary flex-1">
              Go to sign in
            </Link>
          </div>
        </div>
      ) : (
        <form onSubmit={(event) => void handleSubmit(event)} className="space-y-4">
          <div>
            <label htmlFor="school-name" className="label">
              School name
            </label>
            <input
              id="school-name"
              className="input"
              placeholder="Example: Northside Secondary School"
              value={name}
              maxLength={120}
              onChange={(event) => setName(event.target.value)}
            />
            <p className="mt-1.5 text-xs text-navy-700">
              A unique school code is generated automatically. Every account and record stays inside this school.
            </p>
          </div>

          <div>
            <label htmlFor="school-security-code" className="label">
              Security code
            </label>
            <input
              id="school-security-code"
              type="password"
              autoComplete="off"
              className="input"
              placeholder="Enter the school registration security code"
              value={securityCode}
              maxLength={120}
              onChange={(event) => setSecurityCode(event.target.value)}
            />
            <p className="mt-1.5 text-xs text-navy-700">
              Registration is protected. Ask the platform administrator for the security code.
            </p>
          </div>

          {error ? <ErrorBanner message={error} /> : null}

          <button type="submit" className="btn-primary w-full" disabled={submitting}>
            {submitting ? (
              <>
                <Spinner className="h-4 w-4" /> Registering...
              </>
            ) : (
              "Register school"
            )}
          </button>

          <div className="border-t border-navy-100 pt-4 text-sm">
            <Link to="/signin" className="font-bold text-navy-800 underline decoration-gold-500 decoration-2 underline-offset-2 hover:text-navy-950">
              Back to sign in
            </Link>
          </div>
        </form>
      )}
    </AuthLayout>
  );
}
