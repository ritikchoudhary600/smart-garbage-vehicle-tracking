-- Eligibility is read-only. Opening a dashboard still requires an approved session.
create or replace function public.can_open_municipal_dashboard()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p where p.id = auth.uid() and p.status = 'active'
      and (p.role = 'admin' or (p.role in ('resident','driver') and exists (
        select 1 from private.municipal_admin_grants g where g.profile_id = p.id)))
  )
$$;
revoke all on function public.can_open_municipal_dashboard() from public, anon;
grant execute on function public.can_open_municipal_dashboard() to authenticated;

-- Multiple tabs can share a Google session. Regular portal requests keep the base role.
create or replace function private.my_role()
returns public.app_role language sql stable security definer set search_path = ''
as $$
  select case when p.role in ('resident','driver')
    and nullif(current_setting('request.headers', true),'')::jsonb ->> 'x-client-info' = 'sgt-municipal'
    and exists (select 1 from private.municipal_admin_sessions s
      where s.profile_id = p.id and s.session_id = (auth.jwt()->>'session_id')::uuid)
    then 'admin'::public.app_role else p.role end
  from public.profiles p where p.id = auth.uid() and p.status = 'active'
$$;
