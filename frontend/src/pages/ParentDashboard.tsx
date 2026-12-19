import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Card, CopyButton, EmptyState, ErrorBanner, LoadingState } from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { apiFetch, errorMessage } from "../lib/api";
import {
  formatDateTime,
  type ChildLink,
  type DiaryEntry,
  type PrincipalReport,
  type Remark,
  type WelfareAlert,
} from "../lib/types";

function alertTone(level: WelfareAlert["level"]): string {
  if (level === "urgent") return "badge-red";
  if (level === "concern") return "badge-amber";
  return "badge-navy";
}

export default function ParentDashboard() {
  const { profile } = useAuth();

  const [children, setChildren] = useState<ChildLink[]>([]);
  const [childrenLoading, setChildrenLoading] = useState(true);
  const [childrenError, setChildrenError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [remarks, setRemarks] = useState<Remark[]>([]);
  const [entries, setEntries] = useState<DiaryEntry[]>([]);
  const [alerts, setAlerts] = useState<WelfareAlert[]>([]);
  const [childLoading, setChildLoading] = useState(false);
  const [childError, setChildError] = useState<string | null>(null);

  const [reports, setReports] = useState<PrincipalReport[]>([]);
  const [reportsLoading, setReportsLoading] = useState(true);
  const [reportsError, setReportsError] = useState<string | null>(null);

  const loadChildren = useCallback(async () => {
    setChildrenLoading(true);
    setChildrenError(null);
    try {
      const result = await apiFetch<{ children: ChildLink[] }>("/children");
      setChildren(result.children);
      setSelectedId((current) => {
        if (current && result.children.some((child) => child.id === current)) return current;
        return result.children[0]?.id ?? null;
      });
    } catch (err) {
      setChildrenError(errorMessage(err));
    } finally {
      setChildrenLoading(false);
    }
  }, []);

  const loadReports = useCallback(async () => {
    setReportsLoading(true);
    setReportsError(null);
    try {
      const result = await apiFetch<{ reports: PrincipalReport[] }>("/reports");
      setReports(result.reports);
    } catch (err) {
      setReportsError(errorMessage(err));
    } finally {
      setReportsLoading(false);
    }
  }, []);

  const loadChildData = useCallback(async (studentId: string) => {
    setChildLoading(true);
    setChildError(null);
    try {
      const query = `?student_id=${encodeURIComponent(studentId)}`;
      const [remarksResult, diaryResult, alertsResult] = await Promise.all([
        apiFetch<{ remarks: Remark[] }>(`/remarks${query}`),
        apiFetch<{ entries: DiaryEntry[] }>(`/diary${query}`),
        apiFetch<{ alerts: WelfareAlert[] }>(`/welfare-alerts${query}`),
      ]);
      setRemarks(remarksResult.remarks);
      setEntries(diaryResult.entries);
      setAlerts(alertsResult.alerts);
    } catch (err) {
      setChildError(errorMessage(err));
      setRemarks([]);
      setEntries([]);
      setAlerts([]);
    } finally {
      setChildLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadChildren();
    void loadReports();
  }, [loadChildren, loadReports]);

  useEffect(() => {
    if (selectedId) void loadChildData(selectedId);
  }, [selectedId, loadChildData]);

  if (!profile) return null;

  const selectedChild = children.find((child) => child.id === selectedId) ?? null;

  return (
    <div className="space-y-4">
      <section className="relative overflow-hidden rounded-2xl bg-navy-900 p-5 text-white shadow-card sm:p-6">
        <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-gold-400/10 blur-2xl" aria-hidden="true" />
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-gold-300">Parent dashboard</p>
            <h1 className="mt-1 text-2xl font-extrabold tracking-tight sm:text-3xl">Welcome, {profile.full_name.split(" ")[0]}</h1>
            <p className="mt-1 text-sm text-navy-100">
              {profile.school?.name ?? "Your school"} · {children.length} linked {children.length === 1 ? "child" : "children"}
            </p>
          </div>
          <Link to="/link" className="btn-gold">
            Link a child
          </Link>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl bg-navy-800/80 px-3.5 py-2.5">
          <span className="text-[10px] font-bold uppercase tracking-widest text-gold-300">Your Parent ID</span>
          <span className="font-mono text-lg font-black tracking-[0.15em] text-gold-400">{profile.link_code}</span>
          <CopyButton value={profile.link_code} label="Copy" />
          <span className="text-xs text-navy-100/80">Your child enters this ID with their student code.</span>
        </div>
      </section>

      <Card title="Linked children" subtitle="Select a child to see their overview, remarks, shared diary, and welfare alerts.">
        {childrenLoading ? <LoadingState label="Loading linked children..." /> : null}
        {childrenError ? <ErrorBanner message={childrenError} onRetry={() => void loadChildren()} /> : null}
        {!childrenLoading && !childrenError && children.length === 0 ? (
          <EmptyState
            title="No linked children yet"
            message="Ask your child for their Student Code. Then open Link Codes and enter both codes to connect your accounts."
            action={
              <Link to="/link" className="btn-gold">
                Open Link Codes
              </Link>
            }
          />
        ) : null}
        {!childrenLoading && !childrenError && children.length > 0 ? (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2" role="tablist" aria-label="Linked children">
              {children.map((child) => {
                const active = child.id === selectedId;
                return (
                  <button
                    key={child.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setSelectedId(child.id)}
                    className={`min-h-[44px] rounded-xl border px-4 py-2 text-sm font-bold transition-colors ${
                      active
                        ? "border-navy-900 bg-navy-900 text-white shadow-sm"
                        : "border-navy-200 bg-white text-navy-900 hover:border-gold-500 hover:bg-gold-300/20"
                    }`}
                  >
                    {child.full_name}
                    <span className={`ml-2 text-xs font-semibold ${active ? "text-gold-300" : "text-navy-700"}`}>
                      {child.class_name ?? "General"}
                    </span>
                  </button>
                );
              })}
            </div>

            {selectedChild ? (
              <div className="grid gap-2 rounded-xl border border-navy-100 bg-navy-50 px-3.5 py-3 sm:grid-cols-3">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-widest text-navy-700">Child</p>
                  <p className="font-bold text-navy-900">{selectedChild.full_name}</p>
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-widest text-navy-700">Class</p>
                  <p className="font-bold text-navy-900">{selectedChild.class_name ?? "General"}</p>
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-widest text-navy-700">Student code</p>
                  <p className="font-mono font-bold text-navy-900">{selectedChild.link_code}</p>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </Card>

      {selectedChild ? (
        <>
          {childLoading ? <LoadingState label={`Loading ${selectedChild.full_name}'s records...`} /> : null}
          {childError ? (
            <Card>
              <ErrorBanner message={childError} onRetry={() => void loadChildData(selectedChild.id)} />
            </Card>
          ) : null}

          {!childLoading && !childError ? (
            <div className="grid gap-4 lg:grid-cols-2">
              <Card title="Teacher remarks" subtitle={`Remarks written for ${selectedChild.full_name}.`}>
                {remarks.length === 0 ? (
                  <EmptyState title="No remarks yet" message="Remarks from teachers, the counselor, and the principal will appear here." />
                ) : (
                  <ul className="space-y-3">
                    {remarks.map((remark) => (
                      <li key={remark.id} className="rounded-xl border border-navy-100 bg-navy-50 px-3.5 py-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-sm font-bold text-navy-900">{remark.teacher_name}</p>
                          <span className="text-xs font-semibold text-navy-700">{formatDateTime(remark.created_at)}</span>
                        </div>
                        <p className="mt-1.5 whitespace-pre-wrap break-words text-sm text-navy-900">{remark.body}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>

              <Card title="Shared diary entries" subtitle={`Only entries ${selectedChild.full_name} chose to share are shown.`}>
                {entries.length === 0 ? (
                  <EmptyState title="No shared diary entries" message="When your child marks a diary entry as Shared with Parent, it will appear here." />
                ) : (
                  <ul className="space-y-3">
                    {entries.map((entry) => (
                      <li key={entry.id} className="rounded-xl border border-navy-100 bg-navy-50 px-3.5 py-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="badge-gold">Shared by student</span>
                          <span className="text-xs font-semibold text-navy-700">{formatDateTime(entry.created_at)}</span>
                        </div>
                        {entry.mood ? <p className="mt-1.5 text-xs font-bold text-gold-700">Mood: {entry.mood}</p> : null}
                        <p className="mt-1.5 whitespace-pre-wrap break-words text-sm text-navy-900">{entry.body}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>

              <Card title="Welfare alerts" subtitle="Concerns raised by school staff about your child.">
                {alerts.length === 0 ? (
                  <EmptyState title="No welfare alerts" message="There are no welfare alerts for this child right now." />
                ) : (
                  <ul className="space-y-3">
                    {alerts.map((alert) => (
                      <li key={alert.id} className="rounded-xl border border-navy-100 bg-navy-50 px-3.5 py-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className={alertTone(alert.level)}>{alert.level.toUpperCase()}</span>
                            <span className={alert.status === "resolved" ? "badge-green" : "badge-navy"}>{alert.status}</span>
                          </div>
                          <span className="text-xs font-semibold text-navy-700">{formatDateTime(alert.created_at)}</span>
                        </div>
                        <p className="mt-1.5 whitespace-pre-wrap break-words text-sm text-navy-900">{alert.message}</p>
                        <p className="mt-1 text-xs text-navy-700">Raised by {alert.raised_by_name}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>

              <Card title="Principal reports & announcements" subtitle="Updates published for parents by the principal.">
                {reportsLoading ? <LoadingState label="Loading reports..." /> : null}
                {reportsError ? <ErrorBanner message={reportsError} onRetry={() => void loadReports()} /> : null}
                {!reportsLoading && !reportsError && reports.length === 0 ? (
                  <EmptyState title="No reports yet" message="Principal reports and announcements will appear here." />
                ) : null}
                {!reportsLoading && !reportsError && reports.length > 0 ? (
                  <ul className="space-y-3">
                    {reports.map((report) => (
                      <li key={report.id} className="rounded-xl border border-navy-100 bg-navy-50 px-3.5 py-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className={report.category === "report" ? "badge-navy" : "badge-gold"}>
                            {report.category === "report" ? "Report" : "Announcement"}
                          </span>
                          <span className="text-xs font-semibold text-navy-700">{formatDateTime(report.created_at)}</span>
                        </div>
                        <p className="mt-1.5 font-bold text-navy-900">{report.title}</p>
                        <p className="mt-1 whitespace-pre-wrap break-words text-sm text-navy-900">{report.body}</p>
                        <p className="mt-1 text-xs text-navy-700">By {report.principal_name}</p>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </Card>
            </div>
          ) : null}
        </>
      ) : null}

      {!selectedChild && !childrenLoading && !childrenError && children.length > 0 ? (
        <Card>
          <p className="text-sm text-navy-700">Select a child above to view their records.</p>
        </Card>
      ) : null}
    </div>
  );
}
