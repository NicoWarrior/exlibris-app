-- Fix infinite recursion on miembros_club RLS policies by using SECURITY DEFINER helpers

create or replace function public.es_miembro_de_club(p_club_id uuid, p_usuario_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1
    from public.miembros_club mc
    where mc.club_id = p_club_id
      and mc.usuario_id = p_usuario_id
  );
$$;

create or replace function public.es_admin_de_club(p_club_id uuid, p_usuario_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1
    from public.clubes c
    where c.id = p_club_id
      and (c.creado_por = p_usuario_id or c.creador_id = p_usuario_id)
  )
  or exists (
    select 1
    from public.miembros_club mc
    where mc.club_id = p_club_id
      and mc.usuario_id = p_usuario_id
      and mc.rol = 'admin'
  );
$$;

drop policy if exists "Ver miembros de mis clubes" on public.miembros_club;
drop policy if exists "miembros_club_select" on public.miembros_club;
drop policy if exists "Salir o gestionar miembros del club" on public.miembros_club;
drop policy if exists "miembros_club_delete" on public.miembros_club;
drop policy if exists "Unirse a club" on public.miembros_club;
drop policy if exists "miembros_club_insert" on public.miembros_club;
drop policy if exists "Ver clubes públicos o donde soy miembro" on public.clubes;

create policy "miembros_club_select_clean"
on public.miembros_club
for select
to authenticated
using (
  usuario_id = auth.uid()
  or public.es_miembro_de_club(club_id, auth.uid())
);

create policy "miembros_club_insert_clean"
on public.miembros_club
for insert
to authenticated
with check (
  usuario_id = auth.uid()
);

create policy "miembros_club_delete_clean"
on public.miembros_club
for delete
to authenticated
using (
  usuario_id = auth.uid()
  or public.es_admin_de_club(club_id, auth.uid())
);