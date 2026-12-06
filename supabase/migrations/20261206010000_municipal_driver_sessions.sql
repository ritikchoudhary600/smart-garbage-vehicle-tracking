create or replace function private.my_role()
returns public.app_role
language sql stable security definer set search_path = ''
as $$
  select case when p.role in ('resident', 'driver') and exists (
    select 1 from private.municipal_admin_sessions s
    where s.profile_id = p.id and s.session_id = (auth.jwt()->>'session_id')::uuid
  ) then 'admin'::public.app_role else p.role end
  from public.profiles p where p.id = auth.uid() and p.status = 'active'
$$;

create or replace function public.open_municipal_admin_session()
returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  if private.is_admin() then return true; end if;
  insert into private.municipal_admin_sessions (session_id, profile_id)
  select s.id, p.id from public.profiles p
    join private.municipal_admin_grants g on g.profile_id = p.id
    join auth.sessions s on s.user_id = p.id
  where p.id = auth.uid() and p.status = 'active' and p.role in ('resident', 'driver')
    and s.id = (auth.jwt()->>'session_id')::uuid
  on conflict (session_id) do nothing;
  return private.is_admin();
end $$;
revoke all on function public.open_municipal_admin_session() from public, anon;
grant execute on function public.open_municipal_admin_session() to authenticated;
