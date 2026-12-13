alter table public.profiles
  alter column role set default 'student'::public.app_role;

update public.profiles
set role = 'student'::public.app_role
where role = 'reader'::public.app_role;

create table public.teacher_subject_assignments (
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  subject_id uuid not null references public.curriculum_subjects(id) on delete cascade,
  assigned_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (teacher_id, subject_id)
);

alter table public.teacher_subject_assignments enable row level security;
grant select, insert, delete on public.teacher_subject_assignments to authenticated;

create policy teacher_subject_assignments_admin_manage
on public.teacher_subject_assignments for all to authenticated
using ((select private.current_app_role()) = 'admin'::public.app_role)
with check (
  (select private.current_app_role()) = 'admin'::public.app_role
  and exists (
    select 1 from public.profiles p
    where p.id = teacher_subject_assignments.teacher_id
      and p.role = 'teacher'::public.app_role and p.status = 'active'
  )
);

create policy teacher_subject_assignments_teacher_read
on public.teacher_subject_assignments for select to authenticated
using (
  teacher_id = (select auth.uid())
  and (select private.current_app_role()) = 'teacher'::public.app_role
);

create policy curriculum_bibliography_teacher_insert
on public.curriculum_subject_bibliography for insert to authenticated
with check (
  (select private.current_app_role()) = 'teacher'::public.app_role
  and exists (
    select 1 from public.teacher_subject_assignments a
    where a.teacher_id = (select auth.uid())
      and a.subject_id = curriculum_subject_bibliography.subject_id
  )
  and exists (
    select 1 from public.documents d
    where d.id = curriculum_subject_bibliography.document_id and d.is_published = true
  )
);

create policy curriculum_bibliography_teacher_delete
on public.curriculum_subject_bibliography for delete to authenticated
using (
  (select private.current_app_role()) = 'teacher'::public.app_role
  and exists (
    select 1 from public.teacher_subject_assignments a
    where a.teacher_id = (select auth.uid())
      and a.subject_id = curriculum_subject_bibliography.subject_id
  )
);

create or replace function private.admin_manage_profile(
  p_user_id uuid,p_full_name text,p_username text,p_role text,p_status text,
  p_update_username boolean,p_access_message text
)
returns jsonb language plpgsql security definer
set search_path to '' set row_security to 'off'
as $function$
declare
  v_actor uuid := auth.uid();
  v_target public.profiles%rowtype;
  v_role public.app_role;
  v_username text;
  v_status text;
  v_admin_count bigint;
  v_access_message text;
begin
  if v_actor is null or not private.is_current_session_active()
    or not exists (
      select 1 from public.profiles p
      where p.id=v_actor and p.role='admin'::public.app_role and p.status='active'
    )
  then
    raise exception 'Administrator permission required' using errcode='42501';
  end if;
  select * into v_target from public.profiles p where p.id=p_user_id for update;
  if not found then raise exception 'User profile not found' using errcode='P0002'; end if;
  if p_role is not null then
    if p_role not in ('admin','editor','reader','student','teacher') then raise exception 'Invalid role'; end if;
    v_role:=p_role::public.app_role;
  else v_role:=v_target.role; end if;
  if p_status is not null then
    if p_status not in ('active','paused','suspended') then raise exception 'Invalid status'; end if;
    v_status:=p_status;
  else v_status:=v_target.status; end if;
  if p_update_username then
    v_username:=nullif(lower(btrim(coalesce(p_username,''))),'');
    if v_username is not null and v_username !~ '^[a-z0-9._-]{3,32}$' then
      raise exception 'Username inválido: usá 3–32 caracteres (letras, números, punto, guion o guion bajo).';
    end if;
  else v_username:=v_target.username; end if;
  if p_access_message is null then v_access_message:=coalesce(v_target.access_message,'');
  else v_access_message:=left(btrim(p_access_message),1000); end if;
  if v_target.id=v_actor and (v_role<>'admin'::public.app_role or v_status<>'active') then
    raise exception 'No podés quitarte tu propio acceso de administrador.';
  end if;
  if v_target.role='admin'::public.app_role and v_target.status='active'
    and (v_role<>'admin'::public.app_role or v_status<>'active') then
    select count(*) into v_admin_count from public.profiles p
    where p.role='admin'::public.app_role and p.status='active';
    if v_admin_count<=1 then raise exception 'No se puede desactivar al último administrador activo.'; end if;
  end if;
  update public.profiles
  set full_name=coalesce(nullif(btrim(coalesce(p_full_name,'')),''),full_name),
      username=v_username,role=v_role,status=v_status,access_message=v_access_message
  where id=p_user_id;
  if v_role<>'teacher'::public.app_role then
    delete from public.teacher_subject_assignments where teacher_id=p_user_id;
  end if;
  if v_status<>'active' then delete from auth.sessions where user_id=p_user_id; end if;
  select * into v_target from public.profiles p where p.id=p_user_id;
  return to_jsonb(v_target);
end;
$function$;
