create table if not exists public.curriculum_subjects (
  id uuid primary key default gen_random_uuid(),
  subject_number smallint unique,
  year smallint,
  position smallint not null,
  name text not null,
  training_field text not null,
  hours smallint not null check (hours > 0),
  subject_type text not null default 'subject'
    check (subject_type in ('subject','institutional')),
  content text not null default '',
  correlatives text not null default '',
  correlatives_note text not null default '',
  source_pages text not null default '',
  created_at timestamptz not null default now(),
  constraint curriculum_subjects_year_check
    check ((subject_type = 'institutional' and year is null and subject_number is null)
        or (subject_type = 'subject' and year between 1 and 4 and subject_number between 1 and 37))
);

create unique index if not exists curriculum_subjects_year_position_idx
  on public.curriculum_subjects(year, position) where year is not null;

create table if not exists public.curriculum_subject_bibliography (
  subject_id uuid not null references public.curriculum_subjects(id) on delete cascade,
  document_id uuid not null references public.documents(id) on delete cascade,
  sort_order integer not null default 0,
  assigned_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (subject_id, document_id)
);

create index if not exists curriculum_subject_bibliography_document_idx
  on public.curriculum_subject_bibliography(document_id);

alter table public.curriculum_subjects enable row level security;
alter table public.curriculum_subject_bibliography enable row level security;

revoke all on table public.curriculum_subjects from public, anon, authenticated;
revoke all on table public.curriculum_subject_bibliography from public, anon, authenticated;

grant select on table public.curriculum_subjects to authenticated;
grant select, insert, delete on table public.curriculum_subject_bibliography to authenticated;

drop policy if exists curriculum_subjects_active_read on public.curriculum_subjects;
create policy curriculum_subjects_active_read
  on public.curriculum_subjects for select to authenticated
  using ((select private.is_active_user()));

drop policy if exists curriculum_bibliography_active_read on public.curriculum_subject_bibliography;
create policy curriculum_bibliography_active_read
  on public.curriculum_subject_bibliography for select to authenticated
  using ((select private.is_active_user()));

drop policy if exists curriculum_bibliography_admin_insert on public.curriculum_subject_bibliography;
create policy curriculum_bibliography_admin_insert
  on public.curriculum_subject_bibliography for insert to authenticated
  with check (
    (select private.current_app_role()) = 'admin'
    and exists (
      select 1 from public.documents d
      where d.id = document_id and d.is_published = true
    )
  );

drop policy if exists curriculum_bibliography_admin_delete on public.curriculum_subject_bibliography;
create policy curriculum_bibliography_admin_delete
  on public.curriculum_subject_bibliography for delete to authenticated
  using ((select private.current_app_role()) = 'admin');

notify pgrst, 'reload schema';
