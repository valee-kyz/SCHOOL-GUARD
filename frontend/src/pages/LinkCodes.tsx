import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Card, CopyButton, EmptyState, ErrorBanner, LoadingState, Spinner, SuccessBanner } from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { apiFetch, errorMessage } from "../lib/api";
import { formatDateTime, ROLE_LABELS, type LinksResponse } from "../lib/types";

export default function LinkCodes() {
  const { profile } = useAuth();
  const isStudent = profile?.role === "student";
  const isParent = profile?.role === "parent";
  const canLink = isStudent || isParent;

  const [links, setLinks] = useState<LinksResponse | null>(null);
  const [loading, setLoading] = useState(canLink);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [studentCode, setStudentCode] = useState(isStudent ? profile?.link_code ?? "" : "");
  const [parentCode, setParentCode] = useState(isParent ? profile?.link_code ?? "" : "");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadLinks = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const result = await apiFetch<LinksResponse>("/links");
      setLinks(result);
    } catch (err) {
      setLoadError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (canLink) void loadLinks();
  }, [canLink, loadLinks]);

  if (!profile) return null;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitError(null);
    setSuccess(null);
    if (!studentCode.trim() || !parentCode.trim()) {
      setSubmitError("Enter both the student code and the parent ID.");
      return;
    }
    setSubmitting(true);
    try {
      const result = await apiFetch<{
        link: { id: string };
        student: { full_name: string; link_code: string };
        parent: { full_name: string; link_code: string };
        already_linked: boolean;
      }>("/links", {
        method: "POST",
        body: { student_code: studentCode, parent_code: parentCode },
      });
      setSuccess(
        result.already_linked
          ? `${result.student.full_name} and ${result.parent.full_name} are already linked.`
          : `Linked ${result.student.full_name} (${result.student.link_code}) with ${result.parent.full_name} (${result.parent.link_code}).`,
      );
      await loadLinks();
    } catch (err) {
      setSubmitError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="section-title text-xl sm:text-2xl">Student Code + Parent ID linking</h1>
          <p className="mt-1 text-sm text-navy-700">Connect a parent account to a student account inside the same school.</p>
        </div>
        <Link to="/app" className="btn-secondary btn-sm">
          Back to dashboard
        </Link>
      </div>

      <Card title="Your code" subtitle={`Signed in as ${ROLE_LABELS[profile.role]}`}>
        <div className="flex flex-wrap items-center gap-3">
          <div className="rounded-xl bg-navy-900 px-4 py-3 text-white">
            <p className="text-[10px] font-bold uppercase tracking-widest text-gold-300">
              {isStudent ? "Student Code" : isParent ? "Parent ID" : "Staff Code"}
            </p>
            <p className="mt-0.5 font-mono text-2xl font-black tracking-[0.15em] text-gold-400">{profile.link_code}</p>
          </div>
          <CopyButton value={profile.link_code} label="Copy code" />
          <p className="w-full text-xs text-navy-700 sm:w-auto sm:flex-1">
            {isStudent
              ? "Share this student code with your parent. Ask them for their parent ID to finish linking."
              : isParent
                ? "Share this parent ID with your child. Ask them for their student code to finish linking."
                : "Only student and parent accounts use linking codes."}
          </p>
        </div>
      </Card>

      {canLink ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="Link accounts" subtitle="Both accounts must belong to your school.">
            <form onSubmit={(event) => void handleSubmit(event)} className="space-y-4">
              <div>
                <label htmlFor="link-student-code" className="label">
                  Student Code
                </label>
                <input
                  id="link-student-code"
                  className="input font-mono uppercase tracking-widest"
                  placeholder="STU-XXXXXX"
                  value={studentCode}
                  maxLength={32}
                  onChange={(event) => setStudentCode(event.target.value.toUpperCase())}
                />
                {isStudent ? <p className="mt-1 text-xs text-navy-700">Pre-filled with your own student code.</p> : null}
              </div>
              <div>
                <label htmlFor="link-parent-code" className="label">
                  Parent ID
                </label>
                <input
                  id="link-parent-code"
                  className="input font-mono uppercase tracking-widest"
                  placeholder="PAR-XXXXXX"
                  value={parentCode}
                  maxLength={32}
                  onChange={(event) => setParentCode(event.target.value.toUpperCase())}
                />
                {isParent ? <p className="mt-1 text-xs text-navy-700">Pre-filled with your own parent ID.</p> : null}
              </div>

              {submitError ? <ErrorBanner message={submitError} /> : null}
              {success ? <SuccessBanner message={success} /> : null}

              <button type="submit" className="btn-gold w-full" disabled={submitting}>
                {submitting ? (
                  <>
                    <Spinner className="h-4 w-4" /> Linking...
                  </>
                ) : (
                  "Link accounts"
                )}
              </button>
            </form>
          </Card>

          <Card
            title={isParent ? "Linked children" : "Linked parents"}
            subtitle="Links you can see from your account."
          >
            {loading ? <LoadingState label="Loading links..." /> : null}
            {loadError ? <ErrorBanner message={loadError} onRetry={() => void loadLinks()} /> : null}
            {!loading && !loadError && links ? (
              isParent ? (
                links.children.length === 0 ? (
                  <EmptyState title="No linked children yet" message="Enter a Student Code and your Parent ID above to create the first link." />
                ) : (
                  <ul className="space-y-2">
                    {links.children.map((child) => (
                      <li key={child.link_id} className="rounded-xl border border-navy-100 bg-navy-50 px-3.5 py-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="font-bold text-navy-900">{child.full_name}</p>
                          <span className="badge-navy">{child.class_name ?? "No class"}</span>
                        </div>
                        <p className="mt-1 text-xs text-navy-700">
                          Student code: <span className="font-mono font-bold">{child.link_code}</span> · linked {formatDateTime(child.linked_at)}
                        </p>
                      </li>
                    ))}
                  </ul>
                )
              ) : links.parents.length === 0 ? (
                <EmptyState title="No linked parents yet" message="Enter the parent ID from your parent above. Your student code is already filled in." />
              ) : (
                <ul className="space-y-2">
                  {links.parents.map((parent) => (
                    <li key={parent.link_id} className="rounded-xl border border-navy-100 bg-navy-50 px-3.5 py-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-bold text-navy-900">{parent.full_name}</p>
                        <span className="badge-green">Linked</span>
                      </div>
                      <p className="mt-1 text-xs text-navy-700">
                        Parent ID: <span className="font-mono font-bold">{parent.link_code}</span> · linked {formatDateTime(parent.linked_at)}
                      </p>
                    </li>
                  ))}
                </ul>
              )
            ) : null}
          </Card>
        </div>
      ) : (
        <Card title="Linking is for students and parents">
          <p className="text-sm text-navy-700">
            Staff accounts work inside the whole school. Teachers write remarks and moderate chat, while principals publish reports and announcements.
          </p>
        </Card>
      )}
    </div>
  );
}
