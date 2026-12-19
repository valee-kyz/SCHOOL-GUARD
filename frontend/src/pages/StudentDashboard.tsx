import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Card, CopyButton, EmptyState, ErrorBanner, LoadingState, Spinner } from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { apiFetch, errorMessage } from "../lib/api";
import {
  formatDateTime,
  ROLE_LABELS,
  type Assessment,
  type AttendanceAction,
  type AttendanceLog,
  type ChatMessage,
  type DiaryEntry,
  type Remark,
  type Visibility,
} from "../lib/types";

const SAFETY_TIPS = [
  "Tell a trusted adult right away if someone makes you feel unsafe or scared.",
  "Never share your student code, home address, or passwords in class chat.",
  "If a message online feels threatening, do not reply. Save it and show a teacher or parent.",
  "Check your diary privacy setting before you write. Private entries stay only with you.",
  "Walk with a friend or a group on the way to and from school.",
  "If you feel overwhelmed, write it in your diary and tell a teacher or counselor.",
  "Trust your instincts. Leaving a situation that feels wrong is always okay.",
  "Know two adults at school you can talk to if something worries you.",
];

export default function StudentDashboard() {
  const { profile } = useAuth();

  const [entries, setEntries] = useState<DiaryEntry[]>([]);
  const [remarks, setRemarks] = useState<Remark[]>([]);
  const [chatClass, setChatClass] = useState("General");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [attendanceLogs, setAttendanceLogs] = useState<AttendanceLog[]>([]);
  const [assessments, setAssessments] = useState<Assessment[]>([]);
  const [clockingAction, setClockingAction] = useState<AttendanceAction | null>(null);
  const [clockError, setClockError] = useState<string | null>(null);
  const [clockNotice, setClockNotice] = useState<string | null>(null);

  const [diaryBody, setDiaryBody] = useState("");
  const [diaryMood, setDiaryMood] = useState("");
  const [visibility, setVisibility] = useState<Visibility>("private");
  const [diarySaving, setDiarySaving] = useState(false);
  const [diaryError, setDiaryError] = useState<string | null>(null);
  const [diaryNotice, setDiaryNotice] = useState<string | null>(null);
  const [toggleBusy, setToggleBusy] = useState<string | null>(null);
  const [toggleError, setToggleError] = useState<string | null>(null);

  const [chatBody, setChatBody] = useState("");
  const [chatSending, setChatSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  const [tipIndex, setTipIndex] = useState(() => Math.floor(Math.random() * SAFETY_TIPS.length));
  const [tipOpen, setTipOpen] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [diaryResult, remarksResult, chatResult, attendanceResult, assessmentsResult] = await Promise.all([
        apiFetch<{ entries: DiaryEntry[] }>("/diary"),
        apiFetch<{ remarks: Remark[] }>("/remarks"),
        apiFetch<{ class_name: string; messages: ChatMessage[] }>("/chat"),
        apiFetch<{ logs: AttendanceLog[] }>("/attendance"),
        apiFetch<{ assessments: Assessment[] }>("/assessments"),
      ]);
      setEntries(diaryResult.entries);
      setRemarks(remarksResult.remarks);
      setChatClass(chatResult.class_name);
      setMessages(chatResult.messages);
      setAttendanceLogs(attendanceResult.logs);
      setAssessments(assessmentsResult.assessments);
    } catch (err) {
      setLoadError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  if (!profile) return null;

  const handleSaveDiary = async (event: FormEvent) => {
    event.preventDefault();
    setDiaryError(null);
    setDiaryNotice(null);
    if (!diaryBody.trim()) {
      setDiaryError("Write something in your diary first.");
      return;
    }
    setDiarySaving(true);
    try {
      const result = await apiFetch<{ entry: DiaryEntry }>("/diary", {
        method: "POST",
        body: { body: diaryBody, mood: diaryMood, visibility },
      });
      setEntries((prev) => [result.entry, ...prev]);
      setDiaryBody("");
      setDiaryMood("");
      setDiaryNotice(
        result.entry.visibility === "shared"
          ? "Saved. Your linked parent can now read this entry."
          : "Saved as private. Only you can read this entry.",
      );
    } catch (err) {
      setDiaryError(errorMessage(err));
    } finally {
      setDiarySaving(false);
    }
  };

  const handleToggleVisibility = async (entry: DiaryEntry) => {
    const next: Visibility = entry.visibility === "private" ? "shared" : "private";
    setToggleError(null);
    setToggleBusy(entry.id);
    try {
      const result = await apiFetch<{ entry: DiaryEntry }>(`/diary/${entry.id}`, {
        method: "PATCH",
        body: { visibility: next },
      });
      setEntries((prev) => prev.map((item) => (item.id === entry.id ? result.entry : item)));
    } catch (err) {
      setToggleError(errorMessage(err));
    } finally {
      setToggleBusy(null);
    }
  };

  const handleSendMessage = async (event: FormEvent) => {
    event.preventDefault();
    setChatError(null);
    if (!chatBody.trim()) return;
    setChatSending(true);
    try {
      const result = await apiFetch<{ message: ChatMessage }>("/chat", {
        method: "POST",
        body: { body: chatBody },
      });
      setMessages((prev) => [...prev, result.message]);
      setChatBody("");
    } catch (err) {
      setChatError(errorMessage(err));
    } finally {
      setChatSending(false);
    }
  };

  const handleClock = async (action: AttendanceAction) => {
    setClockError(null);
    setClockNotice(null);
    setClockingAction(action);
    try {
      const result = await apiFetch<{ log: AttendanceLog; notifications_created: number }>("/attendance/clock", {
        method: "POST",
        body: { action },
      });
      setAttendanceLogs((prev) => [result.log, ...prev].slice(0, 50));
      const label = action === "clock_in" ? "Clocked in" : "Clocked out";
      setClockNotice(
        result.notifications_created > 0
          ? `${label}. ${result.notifications_created} linked ${result.notifications_created === 1 ? "parent was" : "parents were"} notified.`
          : `${label}. No linked parent to notify yet.`,
      );
    } catch (err) {
      setClockError(errorMessage(err));
    } finally {
      setClockingAction(null);
    }
  };

  const showNextTip = () => {
    setTipIndex((index) => (index + 1) % SAFETY_TIPS.length);
  };

  const latestLog = attendanceLogs[0] ?? null;

  return (
    <div className="space-y-4">
      <section className="relative overflow-hidden rounded-2xl bg-navy-900 p-5 text-white shadow-card sm:p-6">
        <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-gold-400/10 blur-2xl" aria-hidden="true" />
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-gold-300">Student dashboard</p>
            <h1 className="mt-1 text-2xl font-extrabold tracking-tight sm:text-3xl">Hi, {profile.full_name.split(" ")[0]}</h1>
            <p className="mt-1 text-sm text-navy-100">
              Class: <span className="font-bold text-white">{profile.class_name ?? "General"}</span>
              {profile.school?.name ? <> · {profile.school.name}</> : null}
            </p>
          </div>
          <button type="button" className="btn-gold" onClick={() => setTipOpen((open) => !open)} aria-expanded={tipOpen}>
            <span aria-hidden="true">★</span> Safety tip
          </button>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl bg-navy-800/80 px-3.5 py-2.5">
          <span className="text-[10px] font-bold uppercase tracking-widest text-gold-300">Your Student Code</span>
          <span className="font-mono text-lg font-black tracking-[0.15em] text-gold-400">{profile.link_code}</span>
          <CopyButton value={profile.link_code} label="Copy" />
          <span className="text-xs text-navy-100/80">Give this code to your parent to link accounts.</span>
        </div>

        {tipOpen ? (
          <div className="mt-4 rounded-xl border-2 border-gold-400 bg-gold-400 px-4 py-3 text-navy-950">
            <p className="text-xs font-black uppercase tracking-widest">Safety tip</p>
            <p className="mt-1 font-bold">{SAFETY_TIPS[tipIndex]}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className="btn btn-sm bg-navy-900 text-white hover:bg-navy-800" onClick={showNextTip}>
                Another tip
              </button>
              <button type="button" className="btn btn-sm border border-navy-900/30 bg-white/60 text-navy-950 hover:bg-white" onClick={() => setTipOpen(false)}>
                Close
              </button>
            </div>
          </div>
        ) : null}
      </section>

      {loading ? <LoadingState label="Loading your dashboard..." /> : null}
      {loadError ? (
        <Card>
          <ErrorBanner message={loadError} onRetry={() => void loadAll()} />
        </Card>
      ) : null}

      {!loading && !loadError ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card
            title="My diary"
            subtitle="Private entries stay with you. Shared entries are visible to your linked parent."
          >
            <form onSubmit={(event) => void handleSaveDiary(event)} className="space-y-3">
              <div>
                <label htmlFor="diary-body" className="label">
                  New entry
                </label>
                <textarea
                  id="diary-body"
                  className="input"
                  placeholder="How was your day? What is on your mind?"
                  value={diaryBody}
                  maxLength={5000}
                  onChange={(event) => setDiaryBody(event.target.value)}
                />
              </div>

              <div className="flex flex-wrap items-end gap-3">
                <div className="min-w-[140px] flex-1">
                  <label htmlFor="diary-mood" className="label">
                    Mood (optional)
                  </label>
                  <input
                    id="diary-mood"
                    className="input"
                    placeholder="Example: Calm, worried"
                    value={diaryMood}
                    maxLength={40}
                    onChange={(event) => setDiaryMood(event.target.value)}
                  />
                </div>
                <div>
                  <span className="label">Who can read it?</span>
                  <div className="inline-flex rounded-xl border border-navy-200 bg-navy-50 p-1" role="group" aria-label="Diary privacy">
                    <button
                      type="button"
                      aria-pressed={visibility === "private"}
                      onClick={() => setVisibility("private")}
                      className={`min-h-[40px] rounded-lg px-3 py-1.5 text-sm font-bold transition-colors ${
                        visibility === "private" ? "bg-navy-900 text-white shadow-sm" : "text-navy-800 hover:bg-white"
                      }`}
                    >
                      Private
                    </button>
                    <button
                      type="button"
                      aria-pressed={visibility === "shared"}
                      onClick={() => setVisibility("shared")}
                      className={`min-h-[40px] rounded-lg px-3 py-1.5 text-sm font-bold transition-colors ${
                        visibility === "shared" ? "bg-gold-400 text-navy-950 shadow-sm" : "text-navy-800 hover:bg-white"
                      }`}
                    >
                      Shared with Parent
                    </button>
                  </div>
                </div>
              </div>
              <p className="text-xs text-navy-700">
                {visibility === "private"
                  ? "Private: only you can read this entry."
                  : "Shared: your linked parent can read this entry."}
              </p>

              {diaryError ? <ErrorBanner message={diaryError} /> : null}
              {diaryNotice ? (
                <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm font-semibold text-emerald-900" role="status">
                  {diaryNotice}
                </p>
              ) : null}

              <button type="submit" className="btn-gold w-full sm:w-auto" disabled={diarySaving}>
                {diarySaving ? (
                  <>
                    <Spinner className="h-4 w-4" /> Saving...
                  </>
                ) : (
                  "Save diary entry"
                )}
              </button>
            </form>

            <div className="mt-5 border-t border-navy-100 pt-4">
              <h3 className="mb-2 text-sm font-extrabold uppercase tracking-wide text-navy-700">Your entries</h3>
              {toggleError ? <ErrorBanner message={toggleError} /> : null}
              {entries.length === 0 ? (
                <EmptyState title="No diary entries yet" message="Write your first entry above. Choose Private or Shared with Parent before you save." />
              ) : (
                <ul className="space-y-3">
                  {entries.map((entry) => (
                    <li key={entry.id} className="rounded-xl border border-navy-100 bg-navy-50 px-3.5 py-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className={entry.visibility === "shared" ? "badge-gold" : "badge-navy"}>
                          {entry.visibility === "shared" ? "Shared with Parent" : "Private"}
                        </span>
                        <span className="text-xs font-semibold text-navy-700">{formatDateTime(entry.created_at)}</span>
                      </div>
                      {entry.mood ? <p className="mt-1.5 text-xs font-bold text-gold-700">Mood: {entry.mood}</p> : null}
                      <p className="mt-1.5 whitespace-pre-wrap break-words text-sm text-navy-900">{entry.body}</p>
                      <div className="mt-2.5">
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={toggleBusy === entry.id}
                          onClick={() => void handleToggleVisibility(entry)}
                        >
                          {toggleBusy === entry.id
                            ? "Updating..."
                            : entry.visibility === "private"
                              ? "Share with parent"
                              : "Make private"}
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Card>

          <div className="space-y-4">
            <Card
              title="Attendance"
              subtitle="Clock in when you arrive and clock out when you leave. Your linked parents get a notification."
            >
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="btn-gold flex-1"
                  disabled={clockingAction !== null}
                  onClick={() => void handleClock("clock_in")}
                >
                  {clockingAction === "clock_in" ? (
                    <>
                      <Spinner className="h-4 w-4" /> Clocking in...
                    </>
                  ) : (
                    "Clock In"
                  )}
                </button>
                <button
                  type="button"
                  className="btn-primary flex-1"
                  disabled={clockingAction !== null}
                  onClick={() => void handleClock("clock_out")}
                >
                  {clockingAction === "clock_out" ? (
                    <>
                      <Spinner className="h-4 w-4" /> Clocking out...
                    </>
                  ) : (
                    "Clock Out"
                  )}
                </button>
              </div>
              {clockError ? (
                <div className="mt-3">
                  <ErrorBanner message={clockError} />
                </div>
              ) : null}
              {clockNotice ? (
                <p className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm font-semibold text-emerald-900" role="status">
                  {clockNotice}
                </p>
              ) : null}
              {latestLog ? (
                <p className="mt-3 text-sm font-semibold text-navy-900">
                  Last record: {latestLog.action === "clock_in" ? "Clocked in" : "Clocked out"} at{" "}
                  {formatDateTime(latestLog.created_at)}
                </p>
              ) : (
                <p className="mt-3 text-sm text-navy-700">No attendance records yet. Use Clock In when you arrive.</p>
              )}
            </Card>

            <Card
              title="My assessments & results"
              subtitle={`Results recorded for ${profile.class_name ?? "General"}${profile.school?.name ? ` at ${profile.school.name}` : ""}.`}
            >
              {assessments.length === 0 ? (
                <EmptyState
                  title="No results yet"
                  message="When your teacher records an assessment for your class, your result appears here automatically."
                />
              ) : (
                <ul className="space-y-3">
                  {assessments.map((assessment) => (
                    <li key={assessment.id} className="rounded-xl border border-navy-100 bg-navy-50 px-3.5 py-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-navy-900">
                            {assessment.subject} · {assessment.title}
                          </p>
                          <p className="mt-0.5 text-xs font-semibold text-navy-700">
                            {assessment.class_name} · {assessment.teacher_name} · {formatDateTime(assessment.created_at)}
                          </p>
                        </div>
                        <span className={assessment.percentage >= 50 ? "badge-green" : "badge-amber"}>
                          {assessment.score} / {assessment.max_score} ({assessment.percentage}%)
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card title="Teacher remarks" subtitle="Notes from your teachers, counselor, and principal.">
              {remarks.length === 0 ? (
                <EmptyState title="No remarks yet" message="When a teacher writes a remark for you, it will appear here." />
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

            <Card title="Class chat" subtitle={`Class: ${chatClass}`}>
              {messages.length === 0 ? (
                <EmptyState title="No messages yet" message="Say hello to your class. Keep messages kind and respectful." />
              ) : (
                <ul className="mb-3 max-h-80 space-y-2 overflow-y-auto pr-1">
                  {messages.map((message) => {
                    const mine = message.sender_id === profile.id;
                    return (
                      <li key={message.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                        <div
                          className={`max-w-[85%] rounded-2xl px-3.5 py-2 ${
                            mine ? "bg-navy-900 text-white" : "border border-navy-100 bg-navy-50 text-navy-900"
                          }`}
                        >
                          <p className={`text-[11px] font-bold ${mine ? "text-gold-300" : "text-navy-700"}`}>
                            {mine ? "You" : message.sender_name}
                            {message.sender_role !== "student" ? ` · ${ROLE_LABELS[message.sender_role]}` : ""}
                          </p>
                          <p className="mt-0.5 whitespace-pre-wrap break-words text-sm">{message.body}</p>
                          <p className={`mt-0.5 text-[10px] ${mine ? "text-navy-100/70" : "text-navy-700/70"}`}>
                            {formatDateTime(message.created_at)}
                          </p>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}

              {chatError ? <ErrorBanner message={chatError} /> : null}

              <form onSubmit={(event) => void handleSendMessage(event)} className="mt-2 flex items-end gap-2">
                <label htmlFor="student-chat-input" className="sr-only">
                  Message your class
                </label>
                <input
                  id="student-chat-input"
                  className="input flex-1"
                  placeholder="Write a message to your class..."
                  value={chatBody}
                  maxLength={2000}
                  onChange={(event) => setChatBody(event.target.value)}
                />
                <button type="submit" className="btn-primary shrink-0" disabled={chatSending || !chatBody.trim()}>
                  {chatSending ? <Spinner className="h-4 w-4" /> : "Send"}
                </button>
              </form>
            </Card>
          </div>
        </div>
      ) : null}
    </div>
  );
}
