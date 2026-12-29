-- Who helps in a class all year: a student TA, an EA (educational assistant), both or neither.
-- One row per teaching group, so a new school year starts empty.
--
-- Course Hub owns this table and its Courses page edits it. TOC Day Plans reads ta_job, ea_name and
-- ea_job for its day plans. It must never read ta_student_id: a plan shows a student TA's job, not the name.
--
-- Only the schema lives in this repo, because the repo is public.

create table if not exists public.class_helpers (
  teaching_group_id uuid primary key references public.teaching_groups(id) on delete cascade,
  ta_student_id     uuid references public.students(id) on delete set null,
  ta_job            text,
  ea_name           text,
  ea_job            text,
  updated_at        timestamptz not null default now()
);

create index if not exists class_helpers_ta_student_id_idx on public.class_helpers(ta_student_id);

comment on column public.class_helpers.ta_student_id is
  'The student TA. For Course Hub only: no other app may read it or show the name.';

-- The suite's staff pattern (20260918150000_scope_flat_policies_to_staff): staff read, can_write() writes.
alter table public.class_helpers enable row level security;
revoke all on public.class_helpers from anon;
revoke truncate, references, trigger on public.class_helpers from authenticated;
grant select, insert, update, delete on public.class_helpers to authenticated, service_role;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'class_helpers') then
    create policy class_helpers_staff_select on public.class_helpers for select to authenticated using (public.is_staff());
    create policy class_helpers_staff_insert on public.class_helpers for insert to authenticated with check (public.can_write());
    create policy class_helpers_staff_update on public.class_helpers for update to authenticated using (public.can_write()) with check (public.can_write());
    create policy class_helpers_staff_delete on public.class_helpers for delete to authenticated using (public.can_write());
  end if;
end $$;
