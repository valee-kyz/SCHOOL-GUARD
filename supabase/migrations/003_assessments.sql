-- SchoolGuard assessments and grades.
-- One row is one graded assessment result for a student in a class.
-- Every row carries school_id, RLS is enabled, and anon has no access.

create table if not exists public.assessments (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  class_name text not null check (char_length(trim(class_name)) between 1 and 60),
  student_id uuid not null references public.profiles (id) on delete cascade,
  teacher_id uuid not null references public.profiles (id) on delete cascade,
  subject text not null check (char_length(trim(subject)) between 1 and 80),
  title text not null check (char_length(trim(title)) between 1 and 160),
  score numeric(6, 2) not null check (score >= 0),
  max_score numeric(6, 2) not null check (max_score > 0),
  created_at timestamptz not null default now(),
  check (score <= max_score)
);

create index if not exists assessments_school_student_idx
  on public.assessments (school_id, student_id, created_at desc);
create index if not exists assessments_school_class_idx
  on public.assessments (school_id, class_name, created_at desc);

-- Verifies the student belongs to the same school and copies their class name
-- so results stay scoped to school_id and class_name.
create or replace function public.set_assessment_student_class()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  student_class text;
begin
  select class_name into student_class
    from public.profiles
   where id = new.student_id
     and school_id = new.school_id
     and role = 'student';
  if not found then
    raise exception 'The student must belong to the same school';
  end if;
  new.class_name := coalesce(nullif(trim(student_class), ''), 'General');
  return new;
end;
$$;

drop trigger if exists assessments_enforce_school on public.assessments;
create trigger assessments_enforce_school
  before insert or update on public.assessments
  for each row execute function public.set_assessment_student_class();

alter table public.assessments enable row level security;

revoke all on public.assessments from anon, authenticated;

grant select, insert, update, delete on public.assessments to authenticated;
grant all on public.assessments to service_role;

-- Students read their own results. Linked parents read their child's results.
-- Same-school staff can read every result in their school.
create policy assessments_select_scoped on public.assessments
  for select to authenticated
  using (
    school_id = public.current_school_id()
    and (
      student_id = auth.uid()
      or public.is_linked_parent_of(student_id)
      or public.is_staff_at(school_id)
    )
  );

create policy assessments_insert_staff on public.assessments
  for insert to authenticated
  with check (
    school_id = public.current_school_id()
    and teacher_id = auth.uid()
    and public.is_staff_at(school_id)
    and public.is_student_in_school(student_id, school_id)
  );

create policy assessments_update_staff on public.assessments
  for update to authenticated
  using (
    school_id = public.current_school_id()
    and public.is_staff_at(school_id)
    and (teacher_id = auth.uid() or public.current_app_role() = 'principal')
  )
  with check (
    school_id = public.current_school_id()
    and public.is_staff_at(school_id)
    and (teacher_id = auth.uid() or public.current_app_role() = 'principal')
  );

create policy assessments_delete_staff on public.assessments
  for delete to authenticated
  using (
    school_id = public.current_school_id()
    and public.is_staff_at(school_id)
    and (teacher_id = auth.uid() or public.current_app_role() = 'principal')
  );

revoke all on function public.set_assessment_student_class() from public, anon;
