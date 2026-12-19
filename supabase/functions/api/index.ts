// SchoolGuard API edge function.
// Verifies the caller's Supabase token, loads the caller's profile, and scopes
// every query by school_id. Ownership checks (for example parent_student_links)
// run before any record is returned. The service role key stays server-side.

import { createClient, type SupabaseClient, type User } from "npm:@supabase/supabase-js@2";

const ROLES = ["student", "parent", "teacher", "principal", "counselor"] as const;
type Role = (typeof ROLES)[number];
const STAFF_ROLES: Role[] = ["teacher", "principal", "counselor"];
const AUDIENCES = ["all", "parents", "staff", "students"] as const;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const corsHeaders: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
};

type Profile = {
  id: string;
  school_id: string;
  role: Role;
  full_name: string;
  email: string | null;
  class_name: string | null;
  link_code: string;
  created_at: string;
};

type LiteProfile = {
  id: string;
  full_name: string;
  link_code: string;
  role: Role;
  class_name: string | null;
};

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function env(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new HttpError(500, `Missing server configuration: ${name}`);
  return value;
}

let adminClient: SupabaseClient | null = null;
let authClient: SupabaseClient | null = null;

function admin(): SupabaseClient {
  if (!adminClient) {
    adminClient = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return adminClient;
}

function auth(): SupabaseClient {
  if (!authClient) {
    const key = Deno.env.get("SUPABASE_ANON_KEY") ?? env("SUPABASE_SERVICE_ROLE_KEY");
    authClient = createClient(env("SUPABASE_URL"), key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return authClient;
}

async function readJson(req: Request): Promise<Record<string, unknown>> {
  try {
    const value = await req.json();
    if (value && typeof value === "object" && !Array.isArray(value)) {
      return value as Record<string, unknown>;
    }
    return {};
  } catch {
    return {};
  }
}

function textField(body: Record<string, unknown>, key: string): string {
  const value = body[key];
  return typeof value === "string" ? value.trim() : "";
}

function boundedText(value: string, field: string, min: number, max: number): string {
  if (value.length < min) throw new HttpError(400, `${field} is required`);
  if (value.length > max) throw new HttpError(400, `${field} must be at most ${max} characters`);
  return value;
}

function normalizePath(pathname: string): string {
  let path = pathname;
  const functionPrefix = "/functions/v1/api";
  if (path.startsWith(functionPrefix)) {
    path = path.slice(functionPrefix.length) || "/";
  } else if (path.startsWith("/api")) {
    path = path.slice(4) || "/";
  }
  if (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
  return path || "/";
}

async function requireUser(req: Request): Promise<User> {
  const header = req.headers.get("Authorization") ?? req.headers.get("authorization") ?? "";
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) throw new HttpError(401, "Missing bearer token");
  const token = match[1].trim();
  const { data, error } = await auth().auth.getUser(token);
  if (error || !data.user) throw new HttpError(401, "Invalid or expired token");
  return data.user;
}

const PROFILE_COLUMNS = "id, school_id, role, full_name, email, class_name, link_code, created_at";

async function loadProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await admin()
    .from("profiles")
    .select(PROFILE_COLUMNS)
    .eq("id", userId)
    .maybeSingle();
  if (error) throw new HttpError(500, "Could not load profile");
  return (data as Profile | null) ?? null;
}

async function requireProfile(req: Request): Promise<{ user: User; profile: Profile }> {
  const user = await requireUser(req);
  const profile = await loadProfile(user.id);
  if (!profile) throw new HttpError(404, "Profile is not set up for this account");
  return { user, profile };
}

function requireRole(profile: Profile, allowed: Role[], message = "You do not have access to this action"): void {
  if (!allowed.includes(profile.role)) throw new HttpError(403, message);
}

function isStaff(profile: Profile): boolean {
  return STAFF_ROLES.includes(profile.role);
}

function uuidParam(value: string | null | undefined, field: string): string | null {
  if (!value) return null;
  if (!UUID_RE.test(value)) throw new HttpError(400, `${field} is not valid`);
  return value;
}

async function profileMap(ids: string[], schoolId: string): Promise<Map<string, LiteProfile>> {
  const map = new Map<string, LiteProfile>();
  const unique = [...new Set(ids.filter((id) => UUID_RE.test(id)))];
  if (unique.length === 0) return map;
  const { data, error } = await admin()
    .from("profiles")
    .select("id, full_name, link_code, role, class_name")
    .eq("school_id", schoolId)
    .in("id", unique);
  if (error) throw new HttpError(500, "Could not load profile details");
  for (const row of (data ?? []) as LiteProfile[]) map.set(row.id, row);
  return map;
}

async function findStudentInSchool(
  schoolId: string,
  options: { studentId?: string | null; studentCode?: string | null },
): Promise<LiteProfile> {
  let query = admin()
    .from("profiles")
    .select("id, full_name, link_code, role, class_name")
    .eq("school_id", schoolId)
    .eq("role", "student");
  if (options.studentId) {
    const id = uuidParam(options.studentId, "student_id");
    query = query.eq("id", id as string);
  } else if (options.studentCode) {
    query = query.eq("link_code", options.studentCode.toUpperCase());
  } else {
    throw new HttpError(400, "student_id or student_code is required");
  }
  const { data, error } = await query.maybeSingle();
  if (error) throw new HttpError(500, "Could not look up student");
  if (!data) throw new HttpError(404, "Student not found in your school");
  return data as LiteProfile;
}

async function assertParentLinked(parentId: string, studentId: string, schoolId: string): Promise<void> {
  const { data, error } = await admin()
    .from("parent_student_links")
    .select("id")
    .eq("school_id", schoolId)
    .eq("parent_id", parentId)
    .eq("student_id", studentId)
    .maybeSingle();
  if (error) throw new HttpError(500, "Could not verify parent link");
  if (!data) throw new HttpError(403, "You are not linked to this student");
}

async function linkedChildren(parentId: string, schoolId: string) {
  const { data: links, error } = await admin()
    .from("parent_student_links")
    .select("id, student_id, created_at")
    .eq("school_id", schoolId)
    .eq("parent_id", parentId)
    .order("created_at", { ascending: true });
  if (error) throw new HttpError(500, "Could not load linked children");
  const list = links ?? [];
  const profiles = await profileMap(list.map((link) => link.student_id as string), schoolId);
  return list
    .map((link) => {
      const student = profiles.get(link.student_id as string);
      if (!student) return null;
      return {
        id: student.id,
        full_name: student.full_name,
        class_name: student.class_name,
        link_code: student.link_code,
        link_id: link.id as string,
        linked_at: link.created_at as string,
      };
    })
    .filter((child): child is NonNullable<typeof child> => child !== null);
}

async function linkedParentIds(studentId: string, schoolId: string): Promise<string[]> {
  const { data, error } = await admin()
    .from("parent_student_links")
    .select("parent_id")
    .eq("school_id", schoolId)
    .eq("student_id", studentId);
  if (error) throw new HttpError(500, "Could not load linked parents");
  return (data ?? []).map((row) => row.parent_id as string);
}

async function linkedParents(studentId: string, schoolId: string) {
  const { data: links, error } = await admin()
    .from("parent_student_links")
    .select("id, parent_id, created_at")
    .eq("school_id", schoolId)
    .eq("student_id", studentId)
    .order("created_at", { ascending: true });
  if (error) throw new HttpError(500, "Could not load linked parents");
  const list = links ?? [];
  const profiles = await profileMap(list.map((link) => link.parent_id as string), schoolId);
  return list
    .map((link) => {
      const parent = profiles.get(link.parent_id as string);
      if (!parent) return null;
      return {
        id: parent.id,
        full_name: parent.full_name,
        link_code: parent.link_code,
        link_id: link.id as string,
        linked_at: link.created_at as string,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);
}

// ---------------------------------------------------------------------------
// Handlers
// ---------------------------------------------------------------------------

async function handleSchoolRegister(req: Request): Promise<Response> {
  const body = await readJson(req);
  const securityCode = textField(body, "security_code");
  const expectedCode = (Deno.env.get("SCHOOL_REGISTRATION_CODE") ?? "").trim();
  if (!expectedCode) throw new HttpError(500, "School registration is not configured");
  if (!securityCode || securityCode !== expectedCode) {
    throw new HttpError(403, "Invalid school registration security code");
  }
  const name = boundedText(textField(body, "name"), "School name", 2, 120);

  let lastError: unknown = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const { data, error } = await admin()
      .from("schools")
      .insert({ name })
      .select("id, name, school_code, created_at")
      .single();
    if (!error && data) return json({ school: data }, 201);
    lastError = error;
    // Retry only on a generated school_code collision.
    if (!error || error.code !== "23505") break;
  }
  console.error("school registration failed", lastError);
  throw new HttpError(500, "Could not register the school");
}

async function handleCompleteProfile(req: Request): Promise<Response> {
  const user = await requireUser(req);
  const existing = await loadProfile(user.id);
  if (existing) return json({ profile: await withSchool(existing) });

  const body = await readJson(req);
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const roleInput = textField(body, "role") || textField(meta, "role");
  if (!ROLES.includes(roleInput as Role)) {
    throw new HttpError(400, "Select a valid role: student, parent, teacher, principal, or counselor");
  }
  const role = roleInput as Role;

  const schoolCode = (textField(body, "school_code") || textField(meta, "school_code")).toUpperCase();
  if (!schoolCode) throw new HttpError(400, "School code is required");

  const { data: school, error: schoolError } = await admin()
    .from("schools")
    .select("id, name, school_code")
    .eq("school_code", schoolCode)
    .maybeSingle();
  if (schoolError) throw new HttpError(500, "Could not look up school");
  if (!school) throw new HttpError(404, "No school matches that school code");

  const fullNameRaw = textField(body, "full_name") || textField(meta, "full_name") || (user.email ?? "User").split("@")[0];
  const fullName = boundedText(fullNameRaw, "Full name", 1, 120);

  let className: string | null = null;
  if (role === "student") {
    const classRaw = textField(body, "class_name") || textField(meta, "class_name") || "General";
    className = boundedText(classRaw, "Class name", 1, 60);
  }

  const { data: inserted, error: insertError } = await admin()
    .from("profiles")
    .insert({
      id: user.id,
      school_id: school.id,
      role,
      full_name: fullName,
      email: user.email ?? null,
      class_name: className,
    })
    .select(PROFILE_COLUMNS)
    .single();

  if (insertError) {
    if (insertError.code === "23505") {
      const raced = await loadProfile(user.id);
      if (raced) return json({ profile: await withSchool(raced) });
    }
    console.error("profile creation failed", insertError);
    throw new HttpError(500, "Could not create profile");
  }
  return json({ profile: await withSchool(inserted as Profile) }, 201);
}

async function withSchool(profile: Profile) {
  const { data: school, error } = await admin()
    .from("schools")
    .select("id, name, school_code")
    .eq("id", profile.school_id)
    .maybeSingle();
  if (error) throw new HttpError(500, "Could not load school");
  return { ...profile, school };
}

async function handleMe(req: Request): Promise<Response> {
  const { profile } = await requireProfile(req);
  return json({ profile: await withSchool(profile) });
}

async function handleGetLinks(req: Request): Promise<Response> {
  const { profile } = await requireProfile(req);
  if (profile.role === "parent") {
    return json({ code: profile.link_code, role: profile.role, children: await linkedChildren(profile.id, profile.school_id), parents: [] });
  }
  if (profile.role === "student") {
    return json({ code: profile.link_code, role: profile.role, children: [], parents: await linkedParents(profile.id, profile.school_id) });
  }
  return json({ code: profile.link_code, role: profile.role, children: [], parents: [] });
}

async function handleCreateLink(req: Request): Promise<Response> {
  const { profile } = await requireProfile(req);
  const body = await readJson(req);
  const studentCode = boundedText(textField(body, "student_code").toUpperCase(), "Student code", 1, 32);
  const parentCode = boundedText(textField(body, "parent_code").toUpperCase(), "Parent ID", 1, 32);

  const { data: student, error: studentError } = await admin()
    .from("profiles")
    .select("id, full_name, link_code, role, class_name, school_id")
    .eq("school_id", profile.school_id)
    .eq("role", "student")
    .eq("link_code", studentCode)
    .maybeSingle();
  if (studentError) throw new HttpError(500, "Could not look up student");
  if (!student) throw new HttpError(404, "No student in your school has that student code");

  const { data: parent, error: parentError } = await admin()
    .from("profiles")
    .select("id, full_name, link_code, role, school_id")
    .eq("school_id", profile.school_id)
    .eq("role", "parent")
    .eq("link_code", parentCode)
    .maybeSingle();
  if (parentError) throw new HttpError(500, "Could not look up parent");
  if (!parent) throw new HttpError(404, "No parent in your school has that parent ID");

  // The caller must be one of the two people being linked.
  if (profile.id !== parent.id && profile.id !== student.id) {
    throw new HttpError(403, "You can only link your own student or parent account");
  }

  const { data: existing } = await admin()
    .from("parent_student_links")
    .select("id, school_id, parent_id, student_id, created_at")
    .eq("school_id", profile.school_id)
    .eq("parent_id", parent.id)
    .eq("student_id", student.id)
    .maybeSingle();
  if (existing) {
    return json({
      link: existing,
      student: { id: student.id, full_name: student.full_name, link_code: student.link_code, class_name: student.class_name },
      parent: { id: parent.id, full_name: parent.full_name, link_code: parent.link_code },
      already_linked: true,
    });
  }

  const { data: link, error: insertError } = await admin()
    .from("parent_student_links")
    .insert({ school_id: profile.school_id, parent_id: parent.id, student_id: student.id })
    .select("id, school_id, parent_id, student_id, created_at")
    .single();
  if (insertError) {
    console.error("link creation failed", insertError);
    throw new HttpError(500, "Could not create the link");
  }

  return json(
    {
      link,
      student: { id: student.id, full_name: student.full_name, link_code: student.link_code, class_name: student.class_name },
      parent: { id: parent.id, full_name: parent.full_name, link_code: parent.link_code },
      already_linked: false,
    },
    201,
  );
}

async function handleGetChildren(req: Request): Promise<Response> {
  const { profile } = await requireProfile(req);
  requireRole(profile, ["parent"], "Only parent accounts have linked children");
  return json({ children: await linkedChildren(profile.id, profile.school_id) });
}

async function handleGetRemarks(req: Request, url: URL): Promise<Response> {
  const { profile } = await requireProfile(req);
  let targetStudentId: string | null = null;

  if (profile.role === "student") {
    const requested = uuidParam(url.searchParams.get("student_id"), "student_id");
    if (requested && requested !== profile.id) throw new HttpError(403, "You can only read your own remarks");
    targetStudentId = profile.id;
  } else if (profile.role === "parent") {
    targetStudentId = uuidParam(url.searchParams.get("student_id"), "student_id");
    if (!targetStudentId) throw new HttpError(400, "student_id is required");
    await assertParentLinked(profile.id, targetStudentId, profile.school_id);
  } else {
    requireRole(profile, STAFF_ROLES, "You do not have access to remarks");
    targetStudentId = uuidParam(url.searchParams.get("student_id"), "student_id");
    if (targetStudentId) await findStudentInSchool(profile.school_id, { studentId: targetStudentId });
  }

  let query = admin()
    .from("remarks")
    .select("id, school_id, teacher_id, student_id, body, created_at")
    .eq("school_id", profile.school_id);
  if (targetStudentId) query = query.eq("student_id", targetStudentId);
  const { data, error } = await query.order("created_at", { ascending: false }).limit(100);
  if (error) throw new HttpError(500, "Could not load remarks");

  const rows = data ?? [];
  const people = await profileMap(
    rows.flatMap((row) => [row.teacher_id as string, row.student_id as string]),
    profile.school_id,
  );
  const remarks = rows.map((row) => {
    const teacher = people.get(row.teacher_id as string);
    const student = people.get(row.student_id as string);
    return {
      ...row,
      teacher_name: teacher?.full_name ?? "Staff",
      student_name: student?.full_name ?? "Student",
      student_code: student?.link_code ?? null,
      student_class: student?.class_name ?? null,
    };
  });
  return json({ remarks });
}

async function handleCreateRemark(req: Request): Promise<Response> {
  const { profile } = await requireProfile(req);
  requireRole(profile, STAFF_ROLES, "Only teachers, counselors, and principals can write remarks");
  const body = await readJson(req);
  const student = await findStudentInSchool(profile.school_id, {
    studentId: textField(body, "student_id") || null,
    studentCode: textField(body, "student_code") || null,
  });
  const remarkBody = boundedText(textField(body, "body"), "Remark", 1, 2000);

  const { data: remark, error } = await admin()
    .from("remarks")
    .insert({
      school_id: profile.school_id,
      teacher_id: profile.id,
      student_id: student.id,
      body: remarkBody,
    })
    .select("id, school_id, teacher_id, student_id, body, created_at")
    .single();
  if (error) {
    console.error("remark creation failed", error);
    throw new HttpError(500, "Could not save the remark");
  }
  return json(
    {
      remark: {
        ...remark,
        teacher_name: profile.full_name,
        student_name: student.full_name,
        student_code: student.link_code,
        student_class: student.class_name,
      },
    },
    201,
  );
}

async function handleGetDiary(req: Request, url: URL): Promise<Response> {
  const { profile } = await requireProfile(req);
  let targetStudentId: string;
  let sharedOnly = false;

  if (profile.role === "student") {
    const requested = uuidParam(url.searchParams.get("student_id"), "student_id");
    if (requested && requested !== profile.id) throw new HttpError(403, "You can only read your own diary");
    targetStudentId = profile.id;
  } else if (profile.role === "parent") {
    const requested = uuidParam(url.searchParams.get("student_id"), "student_id");
    if (!requested) throw new HttpError(400, "student_id is required");
    await assertParentLinked(profile.id, requested, profile.school_id);
    targetStudentId = requested;
    // Server-side privacy rule: parents only ever receive shared entries.
    sharedOnly = true;
  } else {
    throw new HttpError(403, "Diary entries are private to students and linked parents");
  }

  let query = admin()
    .from("diary_entries")
    .select("id, school_id, student_id, body, mood, visibility, created_at, updated_at")
    .eq("school_id", profile.school_id)
    .eq("student_id", targetStudentId);
  if (sharedOnly) query = query.eq("visibility", "shared");
  const { data, error } = await query.order("created_at", { ascending: false }).limit(200);
  if (error) throw new HttpError(500, "Could not load diary entries");
  return json({ entries: data ?? [] });
}

function parseVisibility(value: unknown): "private" | "shared" {
  if (value === undefined || value === null || value === "") return "private";
  if (value === "private" || value === "shared") return value;
  throw new HttpError(400, "Visibility must be private or shared");
}

async function handleCreateDiary(req: Request): Promise<Response> {
  const { profile } = await requireProfile(req);
  requireRole(profile, ["student"], "Only students can write diary entries");
  const body = await readJson(req);
  const entryBody = boundedText(textField(body, "body"), "Diary entry", 1, 5000);
  const visibility = parseVisibility(body.visibility);
  const moodRaw = textField(body, "mood");
  const mood = moodRaw ? moodRaw.slice(0, 40) : null;

  const { data: entry, error } = await admin()
    .from("diary_entries")
    .insert({
      school_id: profile.school_id,
      student_id: profile.id,
      body: entryBody,
      mood,
      visibility,
    })
    .select("id, school_id, student_id, body, mood, visibility, created_at, updated_at")
    .single();
  if (error) {
    console.error("diary creation failed", error);
    throw new HttpError(500, "Could not save the diary entry");
  }
  return json({ entry }, 201);
}

async function handleUpdateDiary(req: Request, entryId: string): Promise<Response> {
  const { profile } = await requireProfile(req);
  requireRole(profile, ["student"], "Only students can change diary entries");
  if (!UUID_RE.test(entryId)) throw new HttpError(404, "Diary entry not found");
  const body = await readJson(req);

  const patch: Record<string, unknown> = {};
  if (body.body !== undefined) patch.body = boundedText(textField(body, "body"), "Diary entry", 1, 5000);
  if (body.visibility !== undefined) patch.visibility = parseVisibility(body.visibility);
  if (body.mood !== undefined) {
    const moodRaw = textField(body, "mood");
    patch.mood = moodRaw ? moodRaw.slice(0, 40) : null;
  }
  if (Object.keys(patch).length === 0) throw new HttpError(400, "Nothing to update");

  const { data: entry, error } = await admin()
    .from("diary_entries")
    .update(patch)
    .eq("id", entryId)
    .eq("school_id", profile.school_id)
    .eq("student_id", profile.id)
    .select("id, school_id, student_id, body, mood, visibility, created_at, updated_at")
    .maybeSingle();
  if (error) {
    console.error("diary update failed", error);
    throw new HttpError(500, "Could not update the diary entry");
  }
  if (!entry) throw new HttpError(404, "Diary entry not found");
  return json({ entry });
}

async function resolveChatClass(profile: Profile, body: Record<string, unknown>, url: URL): Promise<string> {
  if (profile.role === "student") {
    return (profile.class_name ?? "General").trim() || "General";
  }
  const requested = textField(body, "class_name") || (url.searchParams.get("class_name") ?? "").trim();
  return boundedText(requested, "Class name", 1, 60);
}

async function handleGetChat(req: Request, url: URL): Promise<Response> {
  const { profile } = await requireProfile(req);
  requireRole(profile, ["student", ...STAFF_ROLES], "You do not have access to class chat");
  let className: string;
  if (profile.role === "student") {
    className = (profile.class_name ?? "General").trim() || "General";
  } else {
    className = boundedText((url.searchParams.get("class_name") ?? "").trim(), "Class name", 1, 60);
  }

  const { data, error } = await admin()
    .from("chat_messages")
    .select("id, school_id, class_name, sender_id, body, created_at")
    .eq("school_id", profile.school_id)
    .eq("class_name", className)
    .order("created_at", { ascending: true })
    .limit(200);
  if (error) throw new HttpError(500, "Could not load class chat");

  const rows = data ?? [];
  const senders = await profileMap(rows.map((row) => row.sender_id as string), profile.school_id);
  const messages = rows.map((row) => {
    const sender = senders.get(row.sender_id as string);
    return {
      ...row,
      sender_name: sender?.full_name ?? "Member",
      sender_role: sender?.role ?? "student",
    };
  });
  return json({ class_name: className, messages });
}

async function handleCreateChatMessage(req: Request, url: URL): Promise<Response> {
  const { profile } = await requireProfile(req);
  requireRole(profile, ["student", ...STAFF_ROLES], "You do not have access to class chat");
  const body = await readJson(req);
  const className = await resolveChatClass(profile, body, url);
  const messageBody = boundedText(textField(body, "body"), "Message", 1, 2000);

  const { data: message, error } = await admin()
    .from("chat_messages")
    .insert({
      school_id: profile.school_id,
      class_name: className,
      sender_id: profile.id,
      body: messageBody,
    })
    .select("id, school_id, class_name, sender_id, body, created_at")
    .single();
  if (error) {
    console.error("chat message creation failed", error);
    throw new HttpError(500, "Could not send the message");
  }
  return json(
    { message: { ...message, sender_name: profile.full_name, sender_role: profile.role } },
    201,
  );
}

async function handleDeleteChatMessage(req: Request, messageId: string): Promise<Response> {
  const { profile } = await requireProfile(req);
  requireRole(profile, STAFF_ROLES, "Only staff can moderate class chat");
  if (!UUID_RE.test(messageId)) throw new HttpError(404, "Message not found");
  const { data, error } = await admin()
    .from("chat_messages")
    .delete()
    .eq("id", messageId)
    .eq("school_id", profile.school_id)
    .select("id")
    .maybeSingle();
  if (error) throw new HttpError(500, "Could not delete the message");
  if (!data) throw new HttpError(404, "Message not found");
  return json({ deleted: true, id: data.id });
}

async function handleListClasses(req: Request): Promise<Response> {
  const { profile } = await requireProfile(req);
  requireRole(profile, STAFF_ROLES, "Only staff can list classes");
  const { data, error } = await admin()
    .from("profiles")
    .select("class_name")
    .eq("school_id", profile.school_id)
    .eq("role", "student")
    .not("class_name", "is", null);
  if (error) throw new HttpError(500, "Could not load classes");
  const classes = [...new Set((data ?? []).map((row) => row.class_name as string).filter(Boolean))].sort();
  return json({ classes });
}

async function handleGetReports(req: Request, url: URL): Promise<Response> {
  const { profile } = await requireProfile(req);
  let allowedAudiences: string[];
  if (profile.role === "student") allowedAudiences = ["all", "students"];
  else if (profile.role === "parent") allowedAudiences = ["all", "parents"];
  else allowedAudiences = [...AUDIENCES];

  const category = url.searchParams.get("category");
  if (category && category !== "report" && category !== "announcement") {
    throw new HttpError(400, "category must be report or announcement");
  }

  let query = admin()
    .from("principal_reports")
    .select("id, school_id, principal_id, category, audience, title, body, created_at")
    .eq("school_id", profile.school_id)
    .in("audience", allowedAudiences);
  if (category) query = query.eq("category", category);
  const { data, error } = await query.order("created_at", { ascending: false }).limit(100);
  if (error) throw new HttpError(500, "Could not load reports");

  const rows = data ?? [];
  const principals = await profileMap(rows.map((row) => row.principal_id as string), profile.school_id);
  const reports = rows.map((row) => ({
    ...row,
    principal_name: principals.get(row.principal_id as string)?.full_name ?? "Principal",
  }));
  return json({ reports });
}

async function handleCreateReport(req: Request): Promise<Response> {
  const { profile } = await requireProfile(req);
  requireRole(profile, ["principal"], "Only the principal can publish reports and announcements");
  const body = await readJson(req);

  const categoryRaw = textField(body, "category") || "announcement";
  if (categoryRaw !== "report" && categoryRaw !== "announcement") {
    throw new HttpError(400, "category must be report or announcement");
  }
  const audienceRaw = textField(body, "audience") || "all";
  if (!AUDIENCES.includes(audienceRaw as (typeof AUDIENCES)[number])) {
    throw new HttpError(400, "audience must be all, parents, staff, or students");
  }
  const title = boundedText(textField(body, "title"), "Title", 1, 160);
  const reportBody = boundedText(textField(body, "body"), "Body", 1, 5000);

  const { data: report, error } = await admin()
    .from("principal_reports")
    .insert({
      school_id: profile.school_id,
      principal_id: profile.id,
      category: categoryRaw,
      audience: audienceRaw,
      title,
      body: reportBody,
    })
    .select("id, school_id, principal_id, category, audience, title, body, created_at")
    .single();
  if (error) {
    console.error("report creation failed", error);
    throw new HttpError(500, "Could not publish the post");
  }
  return json({ report: { ...report, principal_name: profile.full_name } }, 201);
}

async function handleDeleteReport(req: Request, reportId: string): Promise<Response> {
  const { profile } = await requireProfile(req);
  requireRole(profile, ["principal"], "Only the principal can delete reports and announcements");
  if (!UUID_RE.test(reportId)) throw new HttpError(404, "Post not found");
  const { data, error } = await admin()
    .from("principal_reports")
    .delete()
    .eq("id", reportId)
    .eq("school_id", profile.school_id)
    .eq("principal_id", profile.id)
    .select("id")
    .maybeSingle();
  if (error) throw new HttpError(500, "Could not delete the post");
  if (!data) throw new HttpError(404, "Post not found");
  return json({ deleted: true, id: data.id });
}

async function handleGetAlerts(req: Request, url: URL): Promise<Response> {
  const { profile } = await requireProfile(req);
  let targetStudentId: string | null = null;

  if (profile.role === "student") {
    const requested = uuidParam(url.searchParams.get("student_id"), "student_id");
    if (requested && requested !== profile.id) throw new HttpError(403, "You can only read your own alerts");
    targetStudentId = profile.id;
  } else if (profile.role === "parent") {
    targetStudentId = uuidParam(url.searchParams.get("student_id"), "student_id");
    if (!targetStudentId) throw new HttpError(400, "student_id is required");
    await assertParentLinked(profile.id, targetStudentId, profile.school_id);
  } else {
    requireRole(profile, STAFF_ROLES, "You do not have access to welfare alerts");
    targetStudentId = uuidParam(url.searchParams.get("student_id"), "student_id");
    if (targetStudentId) await findStudentInSchool(profile.school_id, { studentId: targetStudentId });
  }

  let query = admin()
    .from("welfare_alerts")
    .select("id, school_id, student_id, raised_by, level, message, status, created_at, resolved_at")
    .eq("school_id", profile.school_id);
  if (targetStudentId) query = query.eq("student_id", targetStudentId);
  const { data, error } = await query.order("created_at", { ascending: false }).limit(100);
  if (error) throw new HttpError(500, "Could not load welfare alerts");

  const rows = data ?? [];
  const people = await profileMap(
    rows.flatMap((row) => [row.student_id as string, row.raised_by as string]),
    profile.school_id,
  );
  const alerts = rows.map((row) => ({
    ...row,
    student_name: people.get(row.student_id as string)?.full_name ?? "Student",
    student_code: people.get(row.student_id as string)?.link_code ?? null,
    raised_by_name: people.get(row.raised_by as string)?.full_name ?? "Staff",
  }));
  return json({ alerts });
}

async function handleCreateAlert(req: Request): Promise<Response> {
  const { profile } = await requireProfile(req);
  requireRole(profile, STAFF_ROLES, "Only staff can raise welfare alerts");
  const body = await readJson(req);
  const student = await findStudentInSchool(profile.school_id, {
    studentId: textField(body, "student_id") || null,
    studentCode: textField(body, "student_code") || null,
  });
  const levelRaw = textField(body, "level") || "concern";
  if (!["info", "concern", "urgent"].includes(levelRaw)) {
    throw new HttpError(400, "level must be info, concern, or urgent");
  }
  const message = boundedText(textField(body, "message"), "Alert message", 1, 1000);

  const { data: alert, error } = await admin()
    .from("welfare_alerts")
    .insert({
      school_id: profile.school_id,
      student_id: student.id,
      raised_by: profile.id,
      level: levelRaw,
      message,
    })
    .select("id, school_id, student_id, raised_by, level, message, status, created_at, resolved_at")
    .single();
  if (error) {
    console.error("welfare alert creation failed", error);
    throw new HttpError(500, "Could not save the welfare alert");
  }
  return json(
    {
      alert: {
        ...alert,
        student_name: student.full_name,
        student_code: student.link_code,
        raised_by_name: profile.full_name,
      },
    },
    201,
  );
}

// ---------------------------------------------------------------------------
// Attendance, notifications, and assessments
// ---------------------------------------------------------------------------

const ATTENDANCE_ACTIONS = ["clock_in", "clock_out"] as const;
type AttendanceAction = (typeof ATTENDANCE_ACTIONS)[number];

async function handleClockAttendance(req: Request): Promise<Response> {
  const { profile } = await requireProfile(req);
  requireRole(profile, ["student"], "Only students can clock in or clock out");
  const body = await readJson(req);
  const actionRaw = textField(body, "action");
  if (!ATTENDANCE_ACTIONS.includes(actionRaw as AttendanceAction)) {
    throw new HttpError(400, "action must be clock_in or clock_out");
  }
  const action = actionRaw as AttendanceAction;

  const { data: log, error } = await admin()
    .from("attendance_logs")
    .insert({ school_id: profile.school_id, student_id: profile.id, action })
    .select("id, school_id, student_id, action, created_at")
    .single();
  if (error) {
    console.error("attendance clock failed", error);
    throw new HttpError(500, "Could not save attendance");
  }

  // Notify every linked parent. Attendance is saved even if a notification
  // insert fails, so the student is never blocked from clocking in or out.
  let notificationsCreated = 0;
  try {
    const parentIds = await linkedParentIds(profile.id, profile.school_id);
    if (parentIds.length > 0) {
      const label = action === "clock_in" ? "clocked in" : "clocked out";
      const classLabel = profile.class_name ? ` (${profile.class_name})` : "";
      const rows = parentIds.map((parentId) => ({
        school_id: profile.school_id,
        user_id: parentId,
        student_id: profile.id,
        type: `attendance_${action}`,
        title: `${profile.full_name} ${label}`,
        body: `${profile.full_name}${classLabel} ${label} at school.`,
      }));
      const { error: notifyError } = await admin().from("notifications").insert(rows);
      if (notifyError) console.error("attendance notification failed", notifyError);
      else notificationsCreated = rows.length;
    }
  } catch (notifyError) {
    console.error("attendance notification lookup failed", notifyError);
  }

  return json({ log, notifications_created: notificationsCreated }, 201);
}

async function handleGetAttendance(req: Request, url: URL): Promise<Response> {
  const { profile } = await requireProfile(req);
  let targetStudentId: string | null = null;

  if (profile.role === "student") {
    const requested = uuidParam(url.searchParams.get("student_id"), "student_id");
    if (requested && requested !== profile.id) throw new HttpError(403, "You can only read your own attendance");
    targetStudentId = profile.id;
  } else if (profile.role === "parent") {
    targetStudentId = uuidParam(url.searchParams.get("student_id"), "student_id");
    if (!targetStudentId) throw new HttpError(400, "student_id is required");
    await assertParentLinked(profile.id, targetStudentId, profile.school_id);
  } else {
    requireRole(profile, STAFF_ROLES, "You do not have access to attendance");
    targetStudentId = uuidParam(url.searchParams.get("student_id"), "student_id");
    if (targetStudentId) await findStudentInSchool(profile.school_id, { studentId: targetStudentId });
  }

  let query = admin()
    .from("attendance_logs")
    .select("id, school_id, student_id, action, created_at")
    .eq("school_id", profile.school_id);
  if (targetStudentId) query = query.eq("student_id", targetStudentId);
  const { data, error } = await query.order("created_at", { ascending: false }).limit(50);
  if (error) throw new HttpError(500, "Could not load attendance");
  return json({ logs: data ?? [] });
}

async function handleGetNotifications(req: Request): Promise<Response> {
  const { profile } = await requireProfile(req);
  const { data, error } = await admin()
    .from("notifications")
    .select("id, school_id, user_id, student_id, type, title, body, read_at, created_at")
    .eq("school_id", profile.school_id)
    .eq("user_id", profile.id)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) throw new HttpError(500, "Could not load notifications");

  const rows = data ?? [];
  const students = await profileMap(rows.map((row) => row.student_id as string), profile.school_id);
  const notifications = rows.map((row) => ({
    ...row,
    student_name: students.get(row.student_id as string)?.full_name ?? "Student",
    student_code: students.get(row.student_id as string)?.link_code ?? null,
  }));
  return json({ notifications });
}

function parseScore(value: unknown, field: string): number {
  const num =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim() !== ""
        ? Number(value)
        : NaN;
  if (!Number.isFinite(num)) throw new HttpError(400, `${field} must be a number`);
  return Math.round(num * 100) / 100;
}

type AssessmentRow = {
  id: string;
  school_id: string;
  class_name: string;
  student_id: string;
  teacher_id: string;
  subject: string;
  title: string;
  score: number | string;
  max_score: number | string;
  created_at: string;
};

function decorateAssessment(row: AssessmentRow, studentName: string, studentCode: string | null, teacherName: string) {
  const score = Number(row.score);
  const maxScore = Number(row.max_score);
  return {
    ...row,
    score,
    max_score: maxScore,
    student_name: studentName,
    student_code: studentCode,
    teacher_name: teacherName,
    percentage: maxScore > 0 ? Math.round((score / maxScore) * 1000) / 10 : 0,
  };
}

async function handleGetAssessments(req: Request, url: URL): Promise<Response> {
  const { profile } = await requireProfile(req);
  let targetStudentId: string | null = null;
  let targetClass: string | null = null;

  if (profile.role === "student") {
    // Students always see their own results for their school and class.
    targetStudentId = profile.id;
    targetClass = (profile.class_name ?? "").trim() || "General";
  } else if (profile.role === "parent") {
    targetStudentId = uuidParam(url.searchParams.get("student_id"), "student_id");
    if (!targetStudentId) throw new HttpError(400, "student_id is required");
    await assertParentLinked(profile.id, targetStudentId, profile.school_id);
    const student = await findStudentInSchool(profile.school_id, { studentId: targetStudentId });
    targetClass = (student.class_name ?? "").trim() || "General";
  } else {
    requireRole(profile, STAFF_ROLES, "You do not have access to assessments");
    const requestedStudent = uuidParam(url.searchParams.get("student_id"), "student_id");
    if (requestedStudent) {
      await findStudentInSchool(profile.school_id, { studentId: requestedStudent });
      targetStudentId = requestedStudent;
    }
    targetClass = (url.searchParams.get("class_name") ?? "").trim() || null;
  }

  let query = admin()
    .from("assessments")
    .select("id, school_id, class_name, student_id, teacher_id, subject, title, score, max_score, created_at")
    .eq("school_id", profile.school_id);
  if (targetStudentId) query = query.eq("student_id", targetStudentId);
  if (targetClass) query = query.eq("class_name", targetClass);
  const { data, error } = await query.order("created_at", { ascending: false }).limit(200);
  if (error) throw new HttpError(500, "Could not load assessments");

  const rows = (data ?? []) as AssessmentRow[];
  const people = await profileMap(
    rows.flatMap((row) => [row.student_id, row.teacher_id]),
    profile.school_id,
  );
  const assessments = rows.map((row) => {
    const student = people.get(row.student_id);
    const teacher = people.get(row.teacher_id);
    return decorateAssessment(
      row,
      student?.full_name ?? "Student",
      student?.link_code ?? null,
      teacher?.full_name ?? "Staff",
    );
  });
  return json({ assessments });
}

async function handleCreateAssessment(req: Request): Promise<Response> {
  const { profile } = await requireProfile(req);
  requireRole(profile, STAFF_ROLES, "Only teachers, counselors, and principals can record grades");
  const body = await readJson(req);

  const student = await findStudentInSchool(profile.school_id, {
    studentId: textField(body, "student_id") || null,
    studentCode: textField(body, "student_code") || null,
  });
  const studentClass = (student.class_name ?? "").trim() || "General";
  const requestedClass = textField(body, "class_name");
  if (requestedClass && requestedClass !== studentClass) {
    throw new HttpError(400, `Student is not in class ${requestedClass}`);
  }

  const subject = boundedText(textField(body, "subject"), "Subject", 1, 80);
  const title = boundedText(textField(body, "title"), "Assessment title", 1, 160);
  const score = parseScore(body.score, "Score");
  const maxScore = parseScore(body.max_score, "Maximum score");
  if (maxScore <= 0) throw new HttpError(400, "Maximum score must be greater than 0");
  if (maxScore > 9999.99) throw new HttpError(400, "Maximum score is too large");
  if (score < 0) throw new HttpError(400, "Score cannot be negative");
  if (score > maxScore) throw new HttpError(400, "Score cannot be greater than the maximum score");

  const { data: assessment, error } = await admin()
    .from("assessments")
    .insert({
      school_id: profile.school_id,
      class_name: studentClass,
      student_id: student.id,
      teacher_id: profile.id,
      subject,
      title,
      score,
      max_score: maxScore,
    })
    .select("id, school_id, class_name, student_id, teacher_id, subject, title, score, max_score, created_at")
    .single();
  if (error) {
    console.error("assessment creation failed", error);
    throw new HttpError(500, "Could not save the assessment");
  }

  return json(
    {
      assessment: decorateAssessment(
        assessment as AssessmentRow,
        student.full_name,
        student.link_code,
        profile.full_name,
      ),
    },
    201,
  );
}

// ---------------------------------------------------------------------------
// Router
// ---------------------------------------------------------------------------

async function route(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const path = normalizePath(url.pathname);
  const method = req.method.toUpperCase();

  if (method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });
  if (method === "GET" && path === "/health") return json({ ok: true });

  // Public: school registration returns a new school_code.
  if (method === "POST" && path === "/schools/register") return handleSchoolRegister(req);

  // Account profile completion is idempotent; /me returns the profile.
  if (method === "POST" && path === "/profile") return handleCompleteProfile(req);
  if (method === "GET" && (path === "/me" || path === "/profile")) return handleMe(req);

  // Linking
  if (method === "GET" && path === "/links") return handleGetLinks(req);
  if (method === "POST" && path === "/links") return handleCreateLink(req);
  if (method === "GET" && path === "/children") return handleGetChildren(req);

  // Remarks
  if (method === "GET" && path === "/remarks") return handleGetRemarks(req, url);
  if (method === "POST" && path === "/remarks") return handleCreateRemark(req);

  // Diary
  if (method === "GET" && path === "/diary") return handleGetDiary(req, url);
  if (method === "POST" && path === "/diary") return handleCreateDiary(req);
  const diaryMatch = path.match(/^\/diary\/([^/]+)$/);
  if (method === "PATCH" && diaryMatch) return handleUpdateDiary(req, diaryMatch[1]);

  // Class chat
  if (method === "GET" && path === "/chat") return handleGetChat(req, url);
  if (method === "POST" && path === "/chat") return handleCreateChatMessage(req, url);
  const chatMatch = path.match(/^\/chat\/([^/]+)$/);
  if (method === "DELETE" && chatMatch) return handleDeleteChatMessage(req, chatMatch[1]);
  if (method === "GET" && path === "/classes") return handleListClasses(req);

  // Principal reports and announcements
  if (method === "GET" && path === "/reports") return handleGetReports(req, url);
  if (method === "POST" && path === "/reports") return handleCreateReport(req);
  const reportMatch = path.match(/^\/reports\/([^/]+)$/);
  if (method === "DELETE" && reportMatch) return handleDeleteReport(req, reportMatch[1]);

  // Welfare alerts
  if (method === "GET" && path === "/welfare-alerts") return handleGetAlerts(req, url);
  if (method === "POST" && path === "/welfare-alerts") return handleCreateAlert(req);

  // Attendance and notifications
  if (method === "POST" && path === "/attendance/clock") return handleClockAttendance(req);
  if (method === "GET" && path === "/attendance") return handleGetAttendance(req, url);
  if (method === "GET" && path === "/notifications") return handleGetNotifications(req);

  // Assessments and grades
  if (method === "GET" && path === "/assessments") return handleGetAssessments(req, url);
  if (method === "POST" && path === "/assessments") return handleCreateAssessment(req);

  throw new HttpError(404, "Endpoint not found");
}

Deno.serve(async (req: Request): Promise<Response> => {
  try {
    return await route(req);
  } catch (error) {
    if (error instanceof HttpError) return json({ error: error.message }, error.status);
    console.error("Unhandled API error", error);
    return json({ error: "Internal server error" }, 500);
  }
});
