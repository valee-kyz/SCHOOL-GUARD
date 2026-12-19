import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Card, EmptyState, ErrorBanner, LoadingState, Spinner, SuccessBanner } from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { apiFetch, errorMessage } from "../lib/api";
import {
  formatDateTime,
  ROLE_LABELS,
  type AlertLevel,
  type ChatMessage,
  type Remark,
  type WelfareAlert,
} from "../lib/types";

function alertTone(level: AlertLevel): string {
  if (level === "urgent") return "badge-red";
  if (level === "concern") return "badge-amber";
  return "badge-navy";
}

export default function TeacherDashboard() {
  const { profile } = useAuth();

  const [remarks, setRemarks] = useState<Remark[]>([]);
  const [alerts, setAlerts] = useState<WelfareAlert[]>([]);
  const [classes, setClasses] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [remarkCode, setRemarkCode] = useState("");
  const [remarkBody, setRemarkBody] = useState("");
  const [remarkSaving, setRemarkSaving] = useState(false);
  const [remarkError, setRemarkError] = useState<string | null>(null);
  const [remarkSuccess, setRemarkSuccess] = useState<string | null>(null);

  const [classInput, setClassInput] = useState("General");
  const [activeClass, setActiveClass] = useState("General");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatLoading, setChatLoading] = useState(true);
  const [chatError, setChatError] = useState<string | null>(null);
  const [chatBody, setChatBody] = useState("");
  const [chatSending, setChatSending] = useState(false);
  const [chatActionError, setChatActionError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [alertCode, setAlertCode] = useState("");
  const [alertLevel, setAlertLevel] = useState<AlertLevel>("concern");
  const [alertMessage, setAlertMessage] = useState("");
  const [alertSaving, setAlertSaving] = useState(false);
  const [alertError, setAlertError] = useState<string | null>(null);
  const [alertSuccess, setAlertSuccess] = useState<string | null>(null);

  const loadChat = useCallback(async (className: string) => {
    const trimmed = className.trim();
    if (!trimmed) return;
    setChatLoading(true);
    setChatError(null);
    setChatActionError(null);
    setActiveClass(trimmed);
    try {
      const result = await apiFetch<{ class_name: string; messages: ChatMessage[] }>(
        `/chat?class_name=${encodeURIComponent(trimmed)}`,
      );
      setMessages(result.messages);
    } catch (err) {
      setChatError(errorMessage(err));
      setMessages([]);
    } finally {
      setChatLoading(false);
    }
  }, []);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [remarksResult, alertsResult, classesResult] = await Promise.all([
        apiFetch<{ remarks: Remark[] }>("/remarks"),
        apiFetch<{ alerts: WelfareAlert[] }>("/welfare-alerts"),
        apiFetch<{ classes: string[] }>("/classes"),
      ]);
      setRemarks(remarksResult.remarks);
      setAlerts(alertsResult.alerts);
      setClasses(classesResult.classes);
    } catch (err) {
      setLoadError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
    void loadChat("General");
  }, [loadOverview, loadChat]);

  if (!profile) return null;

  const handleSaveRemark = async (event: FormEvent) => {
    event.preventDefault();
    setRemarkError(null);
    setRemarkSuccess(null);
    if (!remarkCode.trim()) {
      setRemarkError("Enter the student code.");
      return;
    }
    if (!remarkBody.trim()) {
      setRemarkError("Write the remark first.");
      return;
    }
    setRemarkSaving(true);
    try {
      const result = await apiFetch<{ remark: Remark }>("/remarks", {
        method: "POST",
        body: { student_code: remarkCode, body: remarkBody },
      });
      setRemarks((prev) => [result.remark, ...prev]);
      setRemarkSuccess(`Remark saved for ${result.remark.student_name} (${result.remark.student_code ?? ""}).`);
      setRemarkCode("");
      setRemarkBody("");
    } catch (err) {
      setRemarkError(errorMessage(err));
    } finally {
      setRemarkSaving(false);
    }
  };

  const handleSendChat = async (event: FormEvent) => {
    event.preventDefault();
    setChatActionError(null);
    if (!chatBody.trim()) return;
    setChatSending(true);
    try {
      const result = await apiFetch<{ message: ChatMessage }>("/chat", {
        method: "POST",
        body: { class_name: activeClass, body: chatBody },
      });
      setMessages((prev) => [...prev, result.message]);
      setChatBody("");
    } catch (err) {
      setChatActionError(errorMessage(err));
    } finally {
      setChatSending(false);
    }
  };

  const handleDeleteMessage = async (message: ChatMessage) => {
    setChatActionError(null);
    const confirmed = window.confirm(`Delete this message from ${message.sender_name}?`);
    if (!confirmed) return;
    setDeletingId(message.id);
    try {
      await apiFetch<{ deleted: boolean }>(`/chat/${message.id}`, { method: "DELETE" });
      setMessages((prev) => prev.filter((item) => item.id !== message.id));
    } catch (err) {
      setChatActionError(errorMessage(err));
    } finally {
      setDeletingId(null);
    }
  };

  const handleSaveAlert = async (event: FormEvent) => {
    event.preventDefault();
    setAlertError(null);
    setAlertSuccess(null);
    if (!alertCode.trim()) {
      setAlertError("Enter the student code.");
      return;
    }
    if (!alertMessage.trim()) {
      setAlertError("Describe the welfare concern.");
      return;
    }
    setAlertSaving(true);
    try {
      const result = await apiFetch<{ alert: WelfareAlert }>("/welfare-alerts", {
        method: "POST",
        body: { student_code: alertCode, level: alertLevel, message: alertMessage },
      });
      setAlerts((prev) => [result.alert, ...prev]);
      setAlertSuccess(`Alert sent to linked parents of ${result.alert.student_name}.`);
      setAlertCode("");
      setAlertMessage("");
      setAlertLevel("concern");
    } catch (err) {
      setAlertError(errorMessage(err));
    } finally {
      setAlertSaving(false);
    }
  };

  const openAlertCount = alerts.filter((alert) => alert.status === "open").length;

  return (
    <div className="space-y-4">
      <section className="relative overflow-hidden rounded-2xl bg-navy-900 p-5 text-white shadow-card sm:p-6">
        <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-gold-400/10 blur-2xl" aria-hidden="true" />
        <p className="text-xs font-bold uppercase tracking-widest text-gold-300">
          {ROLE_LABELS[profile.role]} dashboard
        </p>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight sm:text-3xl">
          {profile.role === "counselor" ? "Student support" : "Classroom workspace"}
        </h1>
        <p className="mt-1 text-sm text-navy-100">
          {profile.full_name} · {profile.school?.name ?? "Your school"}
        </p>
        <div className="mt-4 grid grid-cols-2 gap-2 sm:max-w-md">
          <div className="rounded-xl bg-navy-800/80 px-3.5 py-2.5">
            <p className="text-[10px] font-bold uppercase tracking-widest text-gold-300">Remarks written</p>
            <p className="text-2xl font-black text-white">{remarks.length}</p>
          </div>
          <div className="rounded-xl bg-navy-800/80 px-3.5 py-2.5">
            <p className="text-[10px] font-bold uppercase tracking-widest text-gold-300">Open welfare alerts</p>
            <p className="text-2xl font-black text-white">{openAlertCount}</p>
          </div>
        </div>
      </section>

      {loading ? <LoadingState label="Loading workspace..." /> : null}
      {loadError ? (
        <Card>
          <ErrorBanner message={loadError} onRetry={() => void loadOverview()} />
        </Card>
      ) : null}

      {!loading && !loadError ? (
        <>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="Remarks composer" subtitle="Write a remark for a student in your school using their Student Code.">
              <form onSubmit={(event) => void handleSaveRemark(event)} className="space-y-3">
                <div>
                  <label htmlFor="remark-student-code" className="label">
                    Student Code
                  </label>
                  <input
                    id="remark-student-code"
                    className="input font-mono uppercase tracking-widest"
                    placeholder="STU-XXXXXX"
                    value={remarkCode}
                    maxLength={32}
                    onChange={(event) => setRemarkCode(event.target.value.toUpperCase())}
                  />
                </div>
                <div>
                  <label htmlFor="remark-body" className="label">
                    Remark
                  </label>
                  <textarea
                    id="remark-body"
                    className="input"
                    placeholder="Example: Good work in class today. Ask for help when you need it."
                    value={remarkBody}
                    maxLength={2000}
                    onChange={(event) => setRemarkBody(event.target.value)}
                  />
                </div>
                {remarkError ? <ErrorBanner message={remarkError} /> : null}
                {remarkSuccess ? <SuccessBanner message={remarkSuccess} /> : null}
                <button type="submit" className="btn-gold w-full sm:w-auto" disabled={remarkSaving}>
                  {remarkSaving ? (
                    <>
                      <Spinner className="h-4 w-4" /> Saving...
                    </>
                  ) : (
                    "Save remark"
                  )}
                </button>
              </form>

              <div className="mt-5 border-t border-navy-100 pt-4">
                <h3 className="mb-2 text-sm font-extrabold uppercase tracking-wide text-navy-700">Recent remarks</h3>
                {remarks.length === 0 ? (
                  <EmptyState title="No remarks yet" message="Remarks you write will appear here, newest first." />
                ) : (
                  <ul className="max-h-[420px] space-y-3 overflow-y-auto pr-1">
                    {remarks.map((remark) => (
                      <li key={remark.id} className="rounded-xl border border-navy-100 bg-navy-50 px-3.5 py-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-sm font-bold text-navy-900">
                            {remark.student_name}
                            {remark.student_code ? (
                              <span className="ml-1.5 font-mono text-xs font-semibold text-navy-700">{remark.student_code}</span>
                            ) : null}
                          </p>
                          <span className="text-xs font-semibold text-navy-700">{formatDateTime(remark.created_at)}</span>
                        </div>
                        <p className="mt-1.5 whitespace-pre-wrap break-words text-sm text-navy-900">{remark.body}</p>
                        <p className="mt-1 text-xs text-navy-700">By {remark.teacher_name}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </Card>

            <Card
              title="Class moderation"
              subtitle="Read class chat and remove messages that break safety rules."
            >
              {classes.length > 0 ? (
                <div className="mb-3 flex flex-wrap gap-2">
                  {classes.map((name) => {
                    const active = name === activeClass;
                    return (
                      <button
                        key={name}
                        type="button"
                        onClick={() => {
                          setClassInput(name);
                          void loadChat(name);
                        }}
                        aria-pressed={active}
                        className={`min-h-[38px] rounded-lg border px-3 py-1.5 text-xs font-bold transition-colors ${
                          active
                            ? "border-navy-900 bg-navy-900 text-white"
                            : "border-navy-200 bg-white text-navy-900 hover:border-gold-500 hover:bg-gold-300/20"
                        }`}
                      >
                        {name}
                      </button>
                    );
                  })}
                </div>
              ) : null}

              <form
                className="mb-3 flex items-end gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  void loadChat(classInput);
                }}
              >
                <div className="flex-1">
                  <label htmlFor="moderation-class" className="label">
                    Class name
                  </label>
                  <input
                    id="moderation-class"
                    className="input"
                    list="teacher-class-list"
                    placeholder="Example: Grade 8A"
                    value={classInput}
                    maxLength={60}
                    onChange={(event) => setClassInput(event.target.value)}
                  />
                  <datalist id="teacher-class-list">
                    {classes.map((name) => (
                      <option key={name} value={name} />
                    ))}
                  </datalist>
                </div>
                <button type="submit" className="btn-primary shrink-0">
                  Load chat
                </button>
              </form>

              {chatLoading ? <LoadingState label={`Loading ${activeClass} chat...`} /> : null}
              {chatError ? <ErrorBanner message={chatError} onRetry={() => void loadChat(activeClass)} /> : null}
              {chatActionError ? <ErrorBanner message={chatActionError} /> : null}

              {!chatLoading && !chatError ? (
                messages.length === 0 ? (
                  <EmptyState title={`No messages in ${activeClass}`} message="When students post in this class chat, their messages will appear here for moderation." />
                ) : (
                  <ul className="max-h-[320px] space-y-2 overflow-y-auto pr-1">
                    {messages.map((message) => {
                      const mine = message.sender_id === profile.id;
                      return (
                        <li key={message.id} className="rounded-xl border border-navy-100 bg-navy-50 px-3 py-2.5">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-navy-900">
                                {message.sender_name}
                                <span className="ml-1.5 font-semibold text-navy-700">
                                  {mine ? "· You" : `· ${ROLE_LABELS[message.sender_role]}`}
                                </span>
                              </p>
                              <p className="text-[10px] font-semibold text-navy-700">{formatDateTime(message.created_at)}</p>
                            </div>
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              disabled={deletingId === message.id}
                              onClick={() => void handleDeleteMessage(message)}
                            >
                              {deletingId === message.id ? "Deleting..." : "Delete"}
                            </button>
                          </div>
                          <p className="mt-1.5 whitespace-pre-wrap break-words text-sm text-navy-900">{message.body}</p>
                        </li>
                      );
                    })}
                  </ul>
                )
              ) : null}

              <form onSubmit={(event) => void handleSendChat(event)} className="mt-3 flex items-end gap-2 border-t border-navy-100 pt-3">
                <div className="flex-1">
                  <label htmlFor="teacher-chat-input" className="sr-only">
                    Message {activeClass}
                  </label>
                  <input
                    id="teacher-chat-input"
                    className="input"
                    placeholder={`Write a message to ${activeClass}...`}
                    value={chatBody}
                    maxLength={2000}
                    onChange={(event) => setChatBody(event.target.value)}
                  />
                </div>
                <button type="submit" className="btn-primary shrink-0" disabled={chatSending || !chatBody.trim()}>
                  {chatSending ? <Spinner className="h-4 w-4" /> : "Send"}
                </button>
              </form>
            </Card>
          </div>

          <Card title="Welfare alerts" subtitle="Raise a welfare concern. Linked parents of the student can see it.">
            <form onSubmit={(event) => void handleSaveAlert(event)} className="grid gap-3 md:grid-cols-[minmax(0,180px)_minmax(0,150px)_minmax(0,1fr)] md:items-end">
              <div>
                <label htmlFor="alert-student-code" className="label">
                  Student Code
                </label>
                <input
                  id="alert-student-code"
                  className="input font-mono uppercase tracking-widest"
                  placeholder="STU-XXXXXX"
                  value={alertCode}
                  maxLength={32}
                  onChange={(event) => setAlertCode(event.target.value.toUpperCase())}
                />
              </div>
              <div>
                <label htmlFor="alert-level" className="label">
                  Level
                </label>
                <select
                  id="alert-level"
                  className="input"
                  value={alertLevel}
                  onChange={(event) => setAlertLevel(event.target.value as AlertLevel)}
                >
                  <option value="info">Info</option>
                  <option value="concern">Concern</option>
                  <option value="urgent">Urgent</option>
                </select>
              </div>
              <div>
                <label htmlFor="alert-message" className="label">
                  Message
                </label>
                <input
                  id="alert-message"
                  className="input"
                  placeholder="Describe the concern for the parent"
                  value={alertMessage}
                  maxLength={1000}
                  onChange={(event) => setAlertMessage(event.target.value)}
                />
              </div>
              <div className="md:col-span-3">
                {alertError ? <ErrorBanner message={alertError} /> : null}
                {alertSuccess ? <SuccessBanner message={alertSuccess} /> : null}
              </div>
              <div className="md:col-span-3">
                <button type="submit" className="btn-gold w-full sm:w-auto" disabled={alertSaving}>
                  {alertSaving ? (
                    <>
                      <Spinner className="h-4 w-4" /> Sending...
                    </>
                  ) : (
                    "Raise welfare alert"
                  )}
                </button>
              </div>
            </form>

            <div className="mt-5 border-t border-navy-100 pt-4">
              <h3 className="mb-2 text-sm font-extrabold uppercase tracking-wide text-navy-700">Recent alerts</h3>
              {alerts.length === 0 ? (
                <EmptyState title="No welfare alerts yet" message="Alerts raised by staff will appear here, newest first." />
              ) : (
                <ul className="space-y-3">
                  {alerts.map((alert) => (
                    <li key={alert.id} className="rounded-xl border border-navy-100 bg-navy-50 px-3.5 py-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={alertTone(alert.level)}>{alert.level.toUpperCase()}</span>
                          <span className={alert.status === "resolved" ? "badge-green" : "badge-navy"}>{alert.status}</span>
                          <span className="text-sm font-bold text-navy-900">
                            {alert.student_name}
                            {alert.student_code ? (
                              <span className="ml-1.5 font-mono text-xs font-semibold text-navy-700">{alert.student_code}</span>
                            ) : null}
                          </span>
                        </div>
                        <span className="text-xs font-semibold text-navy-700">{formatDateTime(alert.created_at)}</span>
                      </div>
                      <p className="mt-1.5 whitespace-pre-wrap break-words text-sm text-navy-900">{alert.message}</p>
                      <p className="mt-1 text-xs text-navy-700">Raised by {alert.raised_by_name}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Card>
        </>
      ) : null}
    </div>
  );
}
