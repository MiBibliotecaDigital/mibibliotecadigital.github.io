create table public.user_favorites (
 user_id uuid not null references public.profiles(id) on delete cascade,
 document_id uuid not null references public.documents(id) on delete cascade,
 created_at timestamptz not null default now(),
 constraint user_favorites_pkey primary key (user_id, document_id)
);
create index user_favorites_document_id_idx on public.user_favorites (document_id);
alter table public.user_favorites enable row level security;
revoke all on table public.user_favorites from anon, authenticated;
grant select, insert, delete on table public.user_favorites to authenticated;
create policy user_favorites_select_own on public.user_favorites for select to authenticated using (user_id = (select auth.uid()));
create policy user_favorites_insert_own on public.user_favorites for insert to authenticated with check (
 user_id = (select auth.uid()) and exists (select 1 from public.documents d where d.id = document_id)
);
create policy user_favorites_delete_own on public.user_favorites for delete to authenticated using (user_id = (select auth.uid()));
