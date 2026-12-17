create or replace function private.admin_manage_profile_roles(
  p_user_id uuid,
  p_full_name text,
  p_username text,
  p_roles text[],
  p_status text,
  p_update_username boolean,
  p_access_message text
)
returns jsonb
language plpgsql
security definer
set search_path to ''
set row_security to 'off'
as $function$
declare
  v_actor uuid := auth.uid();
  v_target public.profiles%rowtype;
  v_roles public.app_role[];
  v_primary_role public.app_role;
  v_username text;
  v_status text;
  v_access_message text;
  v_admin_count bigint;
begin
  if v_actor is null
     or not private.is_current_session_active()
     or not private.has_app_role('admin'::public.app_role)
  then
    raise exception 'Administrator permission required' using errcode = '42501';
  end if;

  if p_roles is null or cardinality(p_roles) = 0 then
    raise exception 'At least one application role must be selected.';
  end if;

  if exists (
    select 1 from unnest(p_roles) as submitted(value)
    where lower(btrim(value)) not in (
      'student', 'teacher', 'editor', 'admin', 'institutional_librarian'
    )
  ) then
    raise exception 'Invalid application role.';
  end if;

  select array_agg(distinct lower(btrim(value))::public.app_role)
    into v_roles
  from unnest(p_roles) as submitted(value);

  select * into v_target
  from public.profiles p
  where p.id = p_user_id
  for update;

  if not found then
    raise exception 'User profile not found' using errcode = 'P0002';
  end if;

  if p_status is not null then
    if p_status not in ('active', 'paused', 'suspended') then
      raise exception 'Invalid status';
    end if;
    v_status := p_status;
  else
    v_status := v_target.status;
  end if;

  if p_update_username then
    v_username := nullif(lower(btrim(coalesce(p_username, ''))), '');
    if v_username is not null and v_username !~ '^[a-z0-9._-]{3,32}$' then
      raise exception 'Username inválido: usá 3–32 caracteres (letras, números, punto, guion o guion bajo).';
    end if;
  else
    v_username := v_target.username;
  end if;

  if p_access_message is null then
    v_access_message := coalesce(v_target.access_message, '');
  else
    v_access_message := left(btrim(p_access_message), 1000);
  end if;

  v_primary_role := case
    when 'admin'::public.app_role = any(v_roles) then 'admin'::public.app_role
    when 'editor'::public.app_role = any(v_roles) then 'editor'::public.app_role
    when 'teacher'::public.app_role = any(v_roles) then 'teacher'::public.app_role
    when 'institutional_librarian'::public.app_role = any(v_roles) then 'institutional_librarian'::public.app_role
    else 'student'::public.app_role
  end;

  if v_target.id = v_actor
     and (not ('admin'::public.app_role = any(v_roles)) or v_status <> 'active')
  then
    raise exception 'No podés quitarte tu propio acceso de administrador.';
  end if;

  if private.profile_has_app_role(v_target.id, 'admin'::public.app_role)
     and v_target.status = 'active'
     and (not ('admin'::public.app_role = any(v_roles)) or v_status <> 'active')
  then
    select count(*) into v_admin_count
    from public.profiles p
    where p.status = 'active'
      and private.profile_has_app_role(p.id, 'admin'::public.app_role);
    if v_admin_count <= 1 then
      raise exception 'No se puede desactivar ni quitar el rol del último administrador activo.';
    end if;
  end if;

  update public.profiles
  set full_name = coalesce(nullif(btrim(coalesce(p_full_name, '')), ''), full_name),
      username = v_username,
      role = v_primary_role,
      status = v_status,
      access_message = v_access_message
  where id = p_user_id;

  delete from public.profile_roles where user_id = p_user_id;
  insert into public.profile_roles(user_id, role, assigned_by)
  select p_user_id, selected.role, v_actor
  from unnest(v_roles) as selected(role);

  if not ('teacher'::public.app_role = any(v_roles)) then
    delete from public.teacher_subject_assignments
    where teacher_id = p_user_id;
  end if;

  if v_status <> 'active' then
    delete from auth.sessions where user_id = p_user_id;
  end if;

  select * into v_target from public.profiles p where p.id = p_user_id;
  return to_jsonb(v_target);
end;
$function$;

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references auth.users(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  category text not null default 'general',
  event_type text not null default 'general',
  title text not null,
  body text not null default '',
  target_type text,
  target_id text,
  target_path text,
  metadata jsonb not null default '{}'::jsonb,
  source_type text,
  source_id uuid,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  constraint notifications_source_unique unique (source_type, source_id)
);

create index notifications_recipient_created_idx
  on public.notifications (recipient_id, created_at desc);
create index notifications_unread_idx
  on public.notifications (recipient_id, created_at desc)
  where read_at is null;

alter table public.notifications enable row level security;

create policy notifications_select_own
  on public.notifications
  for select
  to authenticated
  using (
    recipient_id = (select auth.uid())
    and (select private.is_active_user())
  );

create policy notifications_update_own
  on public.notifications
  for update
  to authenticated
  using (
    recipient_id = (select auth.uid())
    and (select private.is_active_user())
  )
  with check (
    recipient_id = (select auth.uid())
    and (select private.is_active_user())
  );

revoke all on table public.notifications from anon, authenticated;
grant select on table public.notifications to authenticated;
grant update (read_at) on table public.notifications to authenticated;

create or replace function private.mirror_benefit_notification()
returns trigger
language plpgsql
security definer
set search_path to ''
set row_security to 'off'
as $function$
begin
  insert into public.notifications (
    recipient_id, actor_id, category, event_type, title, body,
    target_type, target_id, source_type, source_id, created_at, read_at
  )
  values (
    new.recipient_id, new.actor_id, 'benefits', new.event_type,
    new.title, new.body, 'benefit_request', new.request_id::text,
    'benefit', new.id, new.created_at, new.read_at
  )
  on conflict (source_type, source_id) do update
  set recipient_id = excluded.recipient_id,
      actor_id = excluded.actor_id,
      category = excluded.category,
      event_type = excluded.event_type,
      title = excluded.title,
      body = excluded.body,
      target_type = excluded.target_type,
      target_id = excluded.target_id,
      created_at = excluded.created_at,
      read_at = excluded.read_at
  where public.notifications.recipient_id is distinct from excluded.recipient_id
     or public.notifications.actor_id is distinct from excluded.actor_id
     or public.notifications.category is distinct from excluded.category
     or public.notifications.event_type is distinct from excluded.event_type
     or public.notifications.title is distinct from excluded.title
     or public.notifications.body is distinct from excluded.body
     or public.notifications.target_type is distinct from excluded.target_type
     or public.notifications.target_id is distinct from excluded.target_id
     or public.notifications.created_at is distinct from excluded.created_at
     or public.notifications.read_at is distinct from excluded.read_at;

  return new;
end;
$function$;

revoke all on function private.mirror_benefit_notification() from public, anon, authenticated;

create trigger benefit_notification_mirror_general
  after insert or update of read_at
  on public.benefit_notifications
  for each row
  execute function private.mirror_benefit_notification();

create or replace function private.sync_general_notification_read_state()
returns trigger
language plpgsql
security definer
set search_path to ''
set row_security to 'off'
as $function$
begin
  if new.source_type = 'benefit' and new.source_id is not null then
    update public.benefit_notifications
       set read_at = new.read_at
     where id = new.source_id
       and read_at is distinct from new.read_at;
  end if;
  return new;
end;
$function$;

revoke all on function private.sync_general_notification_read_state() from public, anon, authenticated;

create trigger general_notification_sync_read
  after update of read_at
  on public.notifications
  for each row
  when (old.read_at is distinct from new.read_at)
  execute function private.sync_general_notification_read_state();

insert into public.notifications (
  recipient_id, actor_id, category, event_type, title, body,
  target_type, target_id, source_type, source_id, created_at, read_at
)
select
  bn.recipient_id,
  bn.actor_id,
  'benefits',
  bn.event_type,
  bn.title,
  bn.body,
  'benefit_request',
  bn.request_id::text,
  'benefit',
  bn.id,
  bn.created_at,
  bn.read_at
from public.benefit_notifications bn
on conflict (source_type, source_id) do update
set recipient_id = excluded.recipient_id,
    actor_id = excluded.actor_id,
    category = excluded.category,
    event_type = excluded.event_type,
    title = excluded.title,
    body = excluded.body,
    target_type = excluded.target_type,
    target_id = excluded.target_id,
    created_at = excluded.created_at,
    read_at = excluded.read_at
where public.notifications.recipient_id is distinct from excluded.recipient_id
   or public.notifications.actor_id is distinct from excluded.actor_id
   or public.notifications.category is distinct from excluded.category
   or public.notifications.event_type is distinct from excluded.event_type
   or public.notifications.title is distinct from excluded.title
   or public.notifications.body is distinct from excluded.body
   or public.notifications.target_type is distinct from excluded.target_type
   or public.notifications.target_id is distinct from excluded.target_id
   or public.notifications.created_at is distinct from excluded.created_at
   or public.notifications.read_at is distinct from excluded.read_at;

notify pgrst, 'reload schema';
