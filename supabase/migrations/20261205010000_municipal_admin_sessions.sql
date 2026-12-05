-- Dashboard owners grant an additional portal permission to a specific profile.
-- The stored profile role and ordinary resident sessions retain their scope.
create table private.municipal_admin_grants (
  profile_id uuid primary key references public.profiles(id) on delete cascade
);
create table private.municipal_admin_sessions (
  session_id uuid primary key references auth.sessions(id) on delete cascade,
  profile_id uuid not null references private.municipal_admin_grants(profile_id) on delete cascade
);
revoke all on private.municipal_admin_grants, private.municipal_admin_sessions
  from public, anon, authenticated;

create or replace function private.my_role()
returns public.app_role
language sql stable security definer set search_path = ''
as $$
  select case when p.role = 'resident' and exists (
    select 1 from private.municipal_admin_sessions s
    where s.profile_id = p.id and s.session_id = (auth.jwt()->>'session_id')::uuid
  ) then 'admin'::public.app_role else p.role end
  from public.profiles p where p.id = auth.uid() and p.status = 'active'
$$;

create function public.open_municipal_admin_session()
returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  if private.is_admin() then return true; end if;
  insert into private.municipal_admin_sessions (session_id, profile_id)
  select s.id, p.id from public.profiles p
    join private.municipal_admin_grants g on g.profile_id = p.id
    join auth.sessions s on s.user_id = p.id
  where p.id = auth.uid() and p.status = 'active' and p.role = 'resident'
    and s.id = (auth.jwt()->>'session_id')::uuid
  on conflict (session_id) do nothing;
  return private.is_admin();
end $$;
revoke all on function public.open_municipal_admin_session() from public, anon;
grant execute on function public.open_municipal_admin_session() to authenticated;
