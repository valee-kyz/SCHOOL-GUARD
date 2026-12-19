-- SchoolGuard initial schema
-- Multi-school safety and communication app.
-- Every tenant table carries school_id. RLS is enabled on every table and
-- no anonymous (anon) role can read or write any row.

-- ---------------------------------------------------------------------------
-- Types and tables
-- ---------------------------------------------------------------------------

do $$
begin
  if not exists (select 1 from pg_type where typname = 'app_role') then
    create type public.app_role as enum ('student', 'parent', 'teacher', 'principal', 'counselor');
  end if;
end $$;

create table if not exists public.schools (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 2 and 120),
  school_code text not null unique default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
  created_at timestamptz not null default now()
);

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  school_id uuid not null references public.schools (id) on delete cascade,
  role public.app_role not null,
  full_name text not null check (char_length(trim(full_name)) between 1 and 120),
  email text,
  class_name text check (class_name is null or char_length(trim(class_name)) between 1 and 60),
  link_code text not null unique,
  created_at timestamptz not null default now()
);

create index if not exists profiles_school_role_idx on public.profiles (school_id, role);

create table if not exists public.parent_student_links (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  parent_id uuid not null references public.profiles (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (parent_id, student_id),
  check (parent_id <> student_id)
);

create index if not exists parent_student_links_school_idx on public.parent_student_links (school_id);
create index if not exists parent_student_links_student_idx on public.parent_student_links (student_id);

create table if not exists public.remarks (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  teacher_id uuid not null references public.profiles (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);

create index if not exists remarks_school_student_idx on public.remarks (school_id, student_id, created_at desc);

create table if not exists public.diary_entries (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 5000),
  mood text check (mood is null or char_length(trim(mood)) <= 40),
  visibility text not null default 'private' check (visibility in ('private', 'shared')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists diary_entries_school_student_idx on public.diary_entries (school_id, student_id, created_at desc);

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  class_name text not null check (char_length(trim(class_name)) between 1 and 60),
  sender_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);

create index if not exists chat_messages_school_class_idx on public.chat_messages (school_id, class_name, created_at);

create table if not exists public.principal_reports (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  principal_id uuid not null references public.profiles (id) on delete cascade,
  category text not null default 'announcement' check (category in ('report', 'announcement')),
  audience text not null default 'all' check (audience in ('all', 'parents', 'staff', 'students')),
  title text not null check (char_length(trim(title)) between 1 and 160),
  body text not null check (char_length(trim(body)) between 1 and 5000),
  created_at timestamptz not null default now()
);

create index if not exists principal_reports_school_idx on public.principal_reports (school_id, created_at desc);

create table if not exists public.welfare_alerts (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  raised_by uuid not null references public.profiles (id) on delete cascade,
  level text not null default 'concern' check (level in ('info', 'concern', 'urgent')),
  message text not null check (char_length(trim(message)) between 1 and 1000),
  status text not null default 'open' check (status in ('open', 'resolved')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

create index if not exists welfare_alerts_school_student_idx on public.welfare_alerts (school_id, student_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Triggers: link codes, parent link validation, updated_at
-- ---------------------------------------------------------------------------

-- Assigns a human-readable code (STU-XXXXXX, PAR-XXXXXX, ...) when a profile
-- is created without one.
create or replace function public.set_profile_link_code()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  prefix text;
begin
  if new.link_code is null or char_length(trim(new.link_code)) = 0 then
    prefix := case new.role
      when 'student' then 'STU'
      when 'parent' then 'PAR'
      else 'STF'
    end;
    new.link_code := prefix || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_set_link_code on public.profiles;
create trigger profiles_set_link_code
  before insert on public.profiles
  for each row execute function public.set_profile_link_code();

-- Ensures both sides of a link exist in the same school with the right roles
-- and forces school_id to come from the student record.
create or replace function public.validate_parent_student_link()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  student_school uuid;
  student_role public.app_role;
  parent_school uuid;
  parent_role public.app_role;
begin
  select school_id, role into student_school, student_role
    from public.profiles where id = new.student_id;
  select school_id, role into parent_school, parent_role
    from public.profiles where id = new.parent_id;

  if student_school is null or parent_school is null then
    raise exception 'Both the student and the parent must exist';
  end if;
  if student_role <> 'student' then
    raise exception 'The student account has an invalid role';
  end if;
  if parent_role <> 'parent' then
    raise exception 'The parent account has an invalid role';
  end if;
  if student_school <> parent_school then
    raise exception 'The student and parent must belong to the same school';
  end if;

  new.school_id := student_school;
  return new;
end;
$$;

drop trigger if exists parent_student_links_validate on public.parent_student_links;
create trigger parent_student_links_validate
  before insert or update on public.parent_student_links
  for each row execute function public.validate_parent_student_link();

-- Ensures a remark, alert, etc. cannot point a teacher at a student from
-- another school. Used by triggers below.
create or replace function public.enforce_student_in_staff_school()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not exists (
    select 1 from public.profiles
     where id = new.student_id
       and school_id = new.school_id
       and role = 'student'
  ) then
    raise exception 'The student must belong to the same school';
  end if;
  return new;
end;
$$;

drop trigger if exists remarks_enforce_school on public.remarks;
create trigger remarks_enforce_school
  before insert or update on public.remarks
  for each row execute function public.enforce_student_in_staff_school();

drop trigger if exists welfare_alerts_enforce_school on public.welfare_alerts;
create trigger welfare_alerts_enforce_school
  before insert or update on public.welfare_alerts
  for each row execute function public.enforce_student_in_staff_school();

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists diary_entries_touch_updated_at on public.diary_entries;
create trigger diary_entries_touch_updated_at
  before update on public.diary_entries
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- RLS helpers (SECURITY DEFINER so policies can read profiles/links without
-- recursing into RLS).
-- ---------------------------------------------------------------------------

create or replace function public.current_school_id()
returns uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select school_id from public.profiles where id = auth.uid();
$$;

create or replace function public.current_app_role()
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select role::text from public.profiles where id = auth.uid();
$$;

create or replace function public.current_class_name()
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select class_name from public.profiles where id = auth.uid();
$$;

create or replace function public.is_staff_at(target_school uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.profiles
     where id = auth.uid()
       and school_id = target_school
       and role in ('teacher', 'principal', 'counselor')
  );
$$;

create or replace function public.is_linked_parent_of(target_student uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.parent_student_links
     where parent_id = auth.uid()
       and student_id = target_student
       and school_id = public.current_school_id()
  );
$$;

create or replace function public.is_linked_to_profile(target_profile uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.parent_student_links
     where school_id = public.current_school_id()
       and (
         (parent_id = auth.uid() and student_id = target_profile)
         or (student_id = auth.uid() and parent_id = target_profile)
       )
  );
$$;

create or replace function public.is_student_in_school(target_student uuid, target_school uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.profiles
     where id = target_student
       and school_id = target_school
       and role = 'student'
  );
$$;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

alter table public.schools enable row level security;
alter table public.profiles enable row level security;
alter table public.parent_student_links enable row level security;
alter table public.remarks enable row level security;
alter table public.diary_entries enable row level security;
alter table public.chat_messages enable row level security;
alter table public.principal_reports enable row level security;
alter table public.welfare_alerts enable row level security;

-- Table privileges. Anonymous callers get no access at all. The edge function
-- uses the service role and enforces the same scoping rules itself.
revoke all on public.schools, public.profiles, public.parent_student_links,
  public.remarks, public.diary_entries, public.chat_messages,
  public.principal_reports, public.welfare_alerts from anon, authenticated;

grant select on public.schools to authenticated;
grant all on public.schools to service_role;

grant select on public.profiles to authenticated;
grant update (full_name) on public.profiles to authenticated;
grant all on public.profiles to service_role;

grant select, insert, delete on public.parent_student_links to authenticated;
grant all on public.parent_student_links to service_role;

grant select, insert, update, delete on public.remarks to authenticated;
grant all on public.remarks to service_role;

grant select, insert, update, delete on public.diary_entries to authenticated;
grant all on public.diary_entries to service_role;

grant select, insert, delete on public.chat_messages to authenticated;
grant all on public.chat_messages to service_role;

grant select, insert, update, delete on public.principal_reports to authenticated;
grant all on public.principal_reports to service_role;

grant select, insert, update, delete on public.welfare_alerts to authenticated;
grant all on public.welfare_alerts to service_role;

-- schools: a member can read only their own school.
create policy schools_select_own_school on public.schools
  for select to authenticated
  using (id = public.current_school_id());

-- profiles: own row, linked family members, or staff in the same school.
create policy profiles_select_scoped on public.profiles
  for select to authenticated
  using (
    id = auth.uid()
    or (school_id = public.current_school_id() and public.is_staff_at(school_id))
    or public.is_linked_to_profile(id)
  );

create policy profiles_update_own_name on public.profiles
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- parent_student_links
create policy links_select_scoped on public.parent_student_links
  for select to authenticated
  using (
    parent_id = auth.uid()
    or student_id = auth.uid()
    or (school_id = public.current_school_id() and public.is_staff_at(school_id))
  );

create policy links_insert_own_school on public.parent_student_links
  for insert to authenticated
  with check (
    school_id = public.current_school_id()
    and (parent_id = auth.uid() or student_id = auth.uid())
  );

create policy links_delete_own on public.parent_student_links
  for delete to authenticated
  using (parent_id = auth.uid() and school_id = public.current_school_id());

-- remarks: student, linked parent, or same-school staff.
create policy remarks_select_scoped on public.remarks
  for select to authenticated
  using (
    school_id = public.current_school_id()
    and (
      student_id = auth.uid()
      or public.is_linked_parent_of(student_id)
      or public.is_staff_at(school_id)
    )
  );

create policy remarks_insert_staff on public.remarks
  for insert to authenticated
  with check (
    school_id = public.current_school_id()
    and teacher_id = auth.uid()
    and public.is_staff_at(school_id)
    and public.is_student_in_school(student_id, school_id)
  );

create policy remarks_update_author on public.remarks
  for update to authenticated
  using (teacher_id = auth.uid() and school_id = public.current_school_id())
  with check (teacher_id = auth.uid() and school_id = public.current_school_id());

create policy remarks_delete_author on public.remarks
  for delete to authenticated
  using (teacher_id = auth.uid() and school_id = public.current_school_id());

-- diary_entries: the student owns every entry. A parent reads an entry only
-- when it is shared AND the parent is linked to that student. Staff cannot
-- read student diaries through RLS.
create policy diary_select_owner_or_shared_parent on public.diary_entries
  for select to authenticated
  using (
    school_id = public.current_school_id()
    and (
      student_id = auth.uid()
      or (visibility = 'shared' and public.is_linked_parent_of(student_id))
    )
  );

create policy diary_insert_own on public.diary_entries
  for insert to authenticated
  with check (
    school_id = public.current_school_id()
    and student_id = auth.uid()
    and public.current_app_role() = 'student'
  );

create policy diary_update_own on public.diary_entries
  for update to authenticated
  using (
    student_id = auth.uid()
    and school_id = public.current_school_id()
    and public.current_app_role() = 'student'
  )
  with check (
    student_id = auth.uid()
    and school_id = public.current_school_id()
    and public.current_app_role() = 'student'
  );

create policy diary_delete_own on public.diary_entries
  for delete to authenticated
  using (student_id = auth.uid() and school_id = public.current_school_id());

-- chat_messages: staff at the school see every class; students only see their
-- own class.
create policy chat_select_scoped on public.chat_messages
  for select to authenticated
  using (
    school_id = public.current_school_id()
    and (
      public.is_staff_at(school_id)
      or (public.current_app_role() = 'student' and class_name = public.current_class_name())
    )
  );

create policy chat_insert_scoped on public.chat_messages
  for insert to authenticated
  with check (
    school_id = public.current_school_id()
    and sender_id = auth.uid()
    and public.current_app_role() in ('student', 'teacher', 'principal', 'counselor')
    and (
      public.is_staff_at(school_id)
      or (public.current_app_role() = 'student' and class_name = public.current_class_name())
    )
  );

create policy chat_delete_moderator on public.chat_messages
  for delete to authenticated
  using (
    school_id = public.current_school_id()
    and public.is_staff_at(school_id)
  );

-- principal_reports: same-school members read posts for their audience; only
-- the principal of that school writes.
create policy reports_select_scoped on public.principal_reports
  for select to authenticated
  using (
    school_id = public.current_school_id()
    and (
      public.is_staff_at(school_id)
      or audience = 'all'
      or (audience = 'parents' and public.current_app_role() = 'parent')
      or (audience = 'students' and public.current_app_role() = 'student')
    )
  );

create policy reports_insert_principal on public.principal_reports
  for insert to authenticated
  with check (
    school_id = public.current_school_id()
    and principal_id = auth.uid()
    and public.current_app_role() = 'principal'
  );

create policy reports_update_principal on public.principal_reports
  for update to authenticated
  using (
    principal_id = auth.uid()
    and school_id = public.current_school_id()
    and public.current_app_role() = 'principal'
  )
  with check (
    principal_id = auth.uid()
    and school_id = public.current_school_id()
    and public.current_app_role() = 'principal'
  );

create policy reports_delete_principal on public.principal_reports
  for delete to authenticated
  using (
    principal_id = auth.uid()
    and school_id = public.current_school_id()
    and public.current_app_role() = 'principal'
  );

-- welfare_alerts: student, linked parent, or same-school staff. Staff raise
-- and resolve alerts; only the principal deletes.
create policy alerts_select_scoped on public.welfare_alerts
  for select to authenticated
  using (
    school_id = public.current_school_id()
    and (
      student_id = auth.uid()
      or public.is_linked_parent_of(student_id)
      or public.is_staff_at(school_id)
    )
  );

create policy alerts_insert_staff on public.welfare_alerts
  for insert to authenticated
  with check (
    school_id = public.current_school_id()
    and raised_by = auth.uid()
    and public.is_staff_at(school_id)
    and public.is_student_in_school(student_id, school_id)
  );

create policy alerts_update_staff on public.welfare_alerts
  for update to authenticated
  using (school_id = public.current_school_id() and public.is_staff_at(school_id))
  with check (school_id = public.current_school_id() and public.is_staff_at(school_id));

create policy alerts_delete_principal on public.welfare_alerts
  for delete to authenticated
  using (
    school_id = public.current_school_id()
    and public.current_app_role() = 'principal'
  );

-- ---------------------------------------------------------------------------
-- Function execution privileges
-- ---------------------------------------------------------------------------

revoke all on function public.set_profile_link_code() from public, anon;
revoke all on function public.validate_parent_student_link() from public, anon;
revoke all on function public.enforce_student_in_staff_school() from public, anon;
revoke all on function public.touch_updated_at() from public, anon;

revoke all on function public.current_school_id() from public, anon;
revoke all on function public.current_app_role() from public, anon;
revoke all on function public.current_class_name() from public, anon;
revoke all on function public.is_staff_at(uuid) from public, anon;
revoke all on function public.is_linked_parent_of(uuid) from public, anon;
revoke all on function public.is_linked_to_profile(uuid) from public, anon;
revoke all on function public.is_student_in_school(uuid, uuid) from public, anon;

grant execute on function public.current_school_id() to authenticated, service_role;
grant execute on function public.current_app_role() to authenticated, service_role;
grant execute on function public.current_class_name() to authenticated, service_role;
grant execute on function public.is_staff_at(uuid) to authenticated, service_role;
grant execute on function public.is_linked_parent_of(uuid) to authenticated, service_role;
grant execute on function public.is_linked_to_profile(uuid) to authenticated, service_role;
grant execute on function public.is_student_in_school(uuid, uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Seed-free: schools are created through the API registration endpoint.
-- ---------------------------------------------------------------------------
