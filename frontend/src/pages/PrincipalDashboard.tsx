import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Card, EmptyState, ErrorBanner, LoadingState, Spinner, SuccessBanner } from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { apiFetch, errorMessage } from "../lib/api";
import {
  formatDateTime,
  type PrincipalReport,
  type ReportAudience,
  type ReportCategory,
} from "../lib/types";

const AUDIENCE_LABELS: Record<ReportAudience, string> = {
  all: "Everyone",
  parents: "Parents",
  staff: "Staff",
  students: "Students",
};

export default function PrincipalDashboard() {
  const { profile } = useAuth();

  const [reports, setReports] = useState<PrincipalReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [category, setCategory] = useState<ReportCategory>("announcement");
  const [audience, setAudience] = useState<ReportAudience>("all");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const loadReports = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const result = await apiFetch<{ reports: PrincipalReport[] }>("/reports");
      setReports(result.reports);
    } catch (err) {
      setLoadError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  if (!profile) return null;

  const handlePublish = async (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    setSuccess(null);
    if (!title.trim()) {
      setFormError("Enter a title.");
      return;
    }
    if (!body.trim()) {
      setFormError("Write the report or announcement text.");
      return;
    }
    setSaving(true);
    try {
      const result = await apiFetch<{ report: PrincipalReport }>("/reports", {
        method: "POST",
        body: { category, audience, title, body },
      });
      setReports((prev) => [result.report, ...prev]);
      setSuccess(
        `${result.report.category === "report" ? "Report" : "Announcement"} published for ${AUDIENCE_LABELS[result.report.audience].toLowerCase()}.`,
      );
      setTitle("");
      setBody("");
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (report: PrincipalReport) => {
    setDeleteError(null);
    const confirmed = window.confirm(`Delete "${report.title}"? This cannot be undone.`);
    if (!confirmed) return;
    setDeletingId(report.id);
    try {
      await apiFetch<{ deleted: boolean }>(`/reports/${report.id}`, { method: "DELETE" });
      setReports((prev) => prev.filter((item) => item.id !== report.id));
    } catch (err) {
      setDeleteError(errorMessage(err));
    } finally {
      setDeletingId(null);
    }
  };

  const reportCount = reports.filter((report) => report.category === "report").length;
  const announcementCount = reports.filter((report) => report.category === "announcement").length;

  return (
    <div className="space-y-4">
      <section className="relative overflow-hidden rounded-2xl bg-navy-900 p-5 text-white shadow-card sm:p-6">
        <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-gold-400/10 blur-2xl" aria-hidden="true" />
        <p className="text-xs font-bold uppercase tracking-widest text-gold-300">Principal dashboard</p>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight sm:text-3xl">
          {profile.school?.name ?? "Your school"}
        </h1>
        <p className="mt-1 text-sm text-navy-100">{profile.full_name} · Principal</p>
        <div className="mt-4 grid grid-cols-2 gap-2 sm:max-w-md">
          <div className="rounded-xl bg-navy-800/80 px-3.5 py-2.5">
            <p className="text-[10px] font-bold uppercase tracking-widest text-gold-300">Announcements</p>
            <p className="text-2xl font-black text-white">{announcementCount}</p>
          </div>
          <div className="rounded-xl bg-navy-800/80 px-3.5 py-2.5">
            <p className="text-[10px] font-bold uppercase tracking-widest text-gold-300">Reports</p>
            <p className="text-2xl font-black text-white">{reportCount}</p>
          </div>
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,400px)_minmax(0,1fr)]">
        <Card title="Reports & announcements publisher" subtitle="Publish an update to your school.">
          <form onSubmit={(event) => void handlePublish(event)} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="publish-category" className="label">
                  Type
                </label>
                <select
                  id="publish-category"
                  className="input"
                  value={category}
                  onChange={(event) => setCategory(event.target.value as ReportCategory)}
                >
                  <option value="announcement">Announcement</option>
                  <option value="report">Report</option>
                </select>
              </div>
              <div>
                <label htmlFor="publish-audience" className="label">
                  Audience
                </label>
                <select
                  id="publish-audience"
                  className="input"
                  value={audience}
                  onChange={(event) => setAudience(event.target.value as ReportAudience)}
                >
                  <option value="all">Everyone</option>
                  <option value="parents">Parents</option>
                  <option value="students">Students</option>
                  <option value="staff">Staff</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="publish-title" className="label">
                Title
              </label>
              <input
                id="publish-title"
                className="input"
                placeholder="Example: Parent meeting on Friday"
                value={title}
                maxLength={160}
                onChange={(event) => setTitle(event.target.value)}
              />
            </div>

            <div>
              <label htmlFor="publish-body" className="label">
                Message
              </label>
              <textarea
                id="publish-body"
                className="input min-h-[140px]"
                placeholder="Write the full report or announcement..."
                value={body}
                maxLength={5000}
                onChange={(event) => setBody(event.target.value)}
              />
            </div>

            {formError ? <ErrorBanner message={formError} /> : null}
            {success ? <SuccessBanner message={success} /> : null}

            <button type="submit" className="btn-gold w-full" disabled={saving}>
              {saving ? (
                <>
                  <Spinner className="h-4 w-4" /> Publishing...
                </>
              ) : (
                `Publish ${category === "report" ? "report" : "announcement"}`
              )}
            </button>
          </form>
        </Card>

        <Card title="Published posts" subtitle="Newest first. Delete removes the post for everyone.">
          {deleteError ? <ErrorBanner message={deleteError} /> : null}
          {loading ? <LoadingState label="Loading reports..." /> : null}
          {loadError ? <ErrorBanner message={loadError} onRetry={() => void loadReports()} /> : null}
          {!loading && !loadError && reports.length === 0 ? (
            <EmptyState title="Nothing published yet" message="Use the publisher form to send your first report or announcement." />
          ) : null}
          {!loading && !loadError && reports.length > 0 ? (
            <ul className="space-y-3">
              {reports.map((report) => (
                <li key={report.id} className="rounded-xl border border-navy-100 bg-navy-50 px-3.5 py-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={report.category === "report" ? "badge-navy" : "badge-gold"}>
                        {report.category === "report" ? "Report" : "Announcement"}
                      </span>
                      <span className="badge-green">{AUDIENCE_LABELS[report.audience]}</span>
                    </div>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      disabled={deletingId === report.id}
                      onClick={() => void handleDelete(report)}
                    >
                      {deletingId === report.id ? "Deleting..." : "Delete"}
                    </button>
                  </div>
                  <h3 className="mt-2 text-base font-extrabold text-navy-900">{report.title}</h3>
                  <p className="mt-1 whitespace-pre-wrap break-words text-sm text-navy-900">{report.body}</p>
                  <p className="mt-2 text-xs font-semibold text-navy-700">
                    By {report.principal_name} · {formatDateTime(report.created_at)}
                  </p>
                </li>
              ))}
            </ul>
          ) : null}
        </Card>
      </div>
    </div>
  );
}
