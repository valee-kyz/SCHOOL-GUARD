import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { EmailOtpType } from "@supabase/supabase-js";
import AuthLayout from "../components/AuthLayout";
import { ErrorBanner, LoadingState } from "../components/ui";
import { isSupabaseConfigured, supabase } from "../lib/supabase";

type CallbackOutcome = { ok: true } | { ok: false; message: string };
type Status = "working" | "success" | "error";

const OTP_TYPES: EmailOtpType[] = ["signup", "invite", "magiclink", "recovery", "email_change", "email"];

// A module-level cache keyed by the callback URL keeps the verification
// single-use: React StrictMode double-mounts and remounts reuse the same
// promise instead of exchanging the code or token twice.
let verificationCache: { key: string; promise: Promise<CallbackOutcome> } | null = null;

function looksAlreadyConsumed(message: string): boolean {
  return /already|consumed|invalid flow state|code verifier/i.test(message);
}

async function hasSession(): Promise<boolean> {
  const { data } = await supabase.auth.getSession();
  return Boolean(data.session);
}

async function verifyCallback(): Promise<CallbackOutcome> {
  if (!isSupabaseConfigured) {
    return {
      ok: false,
      message: "Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to frontend/.env.",
    };
  }

  const url = new URL(window.location.href);
  const params = url.searchParams;
  const hash = new URLSearchParams(url.hash.replace(/^#/, ""));

  // Supabase reports failed links in the query string or the hash fragment.
  const urlError =
    params.get("error_description") ||
    hash.get("error_description") ||
    params.get("error") ||
    hash.get("error");

  const code = params.get("code");
  const tokenHash = params.get("token_hash");
  const type = params.get("type");
  const accessToken = hash.get("access_token") || params.get("access_token");
  const refreshToken = hash.get("refresh_token") || params.get("refresh_token");

  // detectSessionInUrl is enabled on the client. getSession() waits for that
  // initialization, which already handles a PKCE `code` or hash tokens.
  if (await hasSession()) return { ok: true };

  let lastError: string | null = null;

  // Hash / implicit tokens: set the session directly when auto-detection did
  // not create one yet.
  if (accessToken && refreshToken) {
    const { error } = await supabase.auth.setSession({
      access_token: accessToken,
      refresh_token: refreshToken,
    });
    if (await hasSession()) return { ok: true };
    if (error) lastError = error.message;
  }

  // PKCE code exchange (fallback if automatic detection did not run).
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (await hasSession()) return { ok: true };
    if (error) lastError = error.message;
  }

  // token_hash links (for example {{ .TokenHash }} in an email template).
  if (tokenHash) {
    if (!type || !OTP_TYPES.includes(type as EmailOtpType)) {
      return { ok: false, message: "This verification link is incomplete. Request a new link and try again." };
    }
    const { error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: type as EmailOtpType,
    });
    if (await hasSession()) return { ok: true };
    if (error) lastError = error.message;
  }

  // Any explicit error ends here, unless it only means the token was already
  // consumed and verification is in fact complete.
  if (urlError) {
    if (looksAlreadyConsumed(urlError)) return { ok: true };
    return { ok: false, message: urlError };
  }

  if (lastError) {
    if (looksAlreadyConsumed(lastError)) return { ok: true };
    return { ok: false, message: lastError };
  }

  // Nothing to exchange: auto-detection consumed the token earlier or the link
  // had no token at all. Without an explicit error, treat verification as done
  // so a successful confirmation never shows a false error.
  return { ok: true };
}

function runVerificationOnce(key: string): Promise<CallbackOutcome> {
  if (!verificationCache || verificationCache.key !== key) {
    verificationCache = { key, promise: verifyCallback() };
  }
  return verificationCache.promise;
}

export default function AuthCallback() {
  const [status, setStatus] = useState<Status>("working");
  const [message, setMessage] = useState<string>("");

  useEffect(() => {
    let active = true;
    void runVerificationOnce(window.location.href).then((outcome) => {
      if (!active) return;
      if (outcome.ok) {
        setStatus("success");
      } else {
        setStatus("error");
        setMessage(outcome.message);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  return (
    <AuthLayout title="Email verification" subtitle="We are confirming your email address.">
      {status === "working" ? <LoadingState label="Verifying your email..." /> : null}

      {status === "success" ? (
        <div className="space-y-4 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-2xl font-black text-emerald-800" aria-hidden="true">
            ✓
          </div>
          <div>
            <p className="text-lg font-extrabold text-navy-900" role="status">
              Verification complete, you can now login
            </p>
            <p className="mt-1 text-sm text-navy-700">Your email address is confirmed. Sign in to open your dashboard.</p>
          </div>
          <Link to="/signin" className="btn-gold w-full">
            Sign In
          </Link>
        </div>
      ) : null}

      {status === "error" ? (
        <div className="space-y-4">
          <ErrorBanner message={message || "Verification could not be completed. Request a new link and try again."} />
          <Link to="/signin" className="btn-secondary w-full">
            Back to Sign In
          </Link>
        </div>
      ) : null}
    </AuthLayout>
  );
}
