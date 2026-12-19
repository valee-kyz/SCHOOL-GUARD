-- SchoolGuard attendance clock-in/out logs and parent notifications.
-- Every table carries school_id, RLS is enabled, and anon has no access.

create table if not exists public.attendance_logs (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  action text not null check (action in ('clock_in', 'clock_out')),
  created_at timestamptz not null default now()
);

create index if not exists attendance_logs_school_student_idx
  on public.attendance_logs (school_id, student_id, created_at desc);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  type text not null check (type in ('attendance_clock_in', 'attendance_clock_out')),
  title text not null check (char_length(trim(title)) between 1 and 160),
  body text not null check (char_length(trim(body)) between 1 and 1000),
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists notifications_school_user_idx
  on public.notifications (school_id, user_id, created_at desc);

-- The referenced student must belong to the same school. Reuses the helper
-- trigger function from 001_init.sql.
drop trigger if exists attendance_logs_enforce_school on public.attendance_logs;
create trigger attendance_logs_enforce_school
  before insert or update on public.attendance_logs
  for each row execute function public.enforce_student_in_staff_school();

drop trigger if exists notifications_enforce_school on public.notifications;
create trigger notifications_enforce_school
  before insert or update on public.notifications
  for each row execute function public.enforce_student_in_staff_school();

alter table public.attendance_logs enable row level security;
alter table public.notifications enable row level security;

revoke all on public.attendance_logs, public.notifications from anon, authenticated;

grant select, insert on public.attendance_logs to authenticated;
grant all on public.attendance_logs to service_role;

grant select on public.notifications to authenticated;
grant all on public.notifications to service_role;

-- attendance_logs: the student owns their rows; linked parents and same-school
-- staff can read them. Only the student can insert their own clock event.
create policy attendance_select_scoped on public.attendance_logs
  for select to authenticated
  using (
    school_id = public.current_school_id()
    and (
      student_id = auth.uid()
      or public.is_linked_parent_of(student_id)
      or public.is_staff_at(school_id)
    )
  );

create policy attendance_insert_own on public.attendance_logs
  for insert to authenticated
  with check (
    school_id = public.current_school_id()
    and student_id = auth.uid()
    and public.current_app_role() = 'student'
  );

-- notifications: only the recipient can read their own notifications. Inserts
-- happen through the edge function (service role) after checking links.
create policy notifications_select_own on public.notifications
  for select to authenticated
  using (
    school_id = public.current_school_id()
    and user_id = auth.uid()
  );
