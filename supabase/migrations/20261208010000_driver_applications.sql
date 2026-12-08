create table public.driver_applications (
  applicant_id uuid primary key references public.profiles(id) on delete cascade,
  phone text not null check (length(btrim(phone)) between 1 and 30),
  ward text not null check (length(btrim(ward)) between 1 and 100),
  licence_type text not null check (length(btrim(licence_type)) between 1 and 100),
  experience text not null check (length(btrim(experience)) between 1 and 120),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  submitted_at timestamptz not null default now()
);
alter table public.driver_applications enable row level security;
revoke all on public.driver_applications from public, anon, authenticated;
grant select on public.driver_applications to authenticated;
grant insert (applicant_id, phone, ward, licence_type, experience)
  on public.driver_applications to authenticated;
create policy read_driver_applications on public.driver_applications for select to authenticated
  using (applicant_id = auth.uid() or private.is_admin());
create policy submit_driver_application on public.driver_applications for insert to authenticated
  with check (applicant_id = auth.uid() and exists (
    select 1 from public.profiles p where p.id = auth.uid()
      and p.status = 'active' and p.role in ('resident','pending')
  ));
create function public.review_driver_application(p_applicant uuid, p_approve boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'Municipal admin access required' using errcode = '42501';
  end if;
  if p_approve is null then raise exception 'Select a decision'; end if;
  update public.driver_applications set status = case when p_approve then 'approved' else 'rejected' end
    where applicant_id = p_applicant and status = 'pending';
  if not found then raise exception 'This application has already been reviewed or is unavailable'; end if;
  if p_approve then
    update public.profiles set role = 'driver' where id = p_applicant
      and status = 'active' and role in ('pending','resident','driver');
    if not found then raise exception 'This account is no longer eligible'; end if;
  end if;
end $$;
revoke all on function public.review_driver_application(uuid, boolean) from public, anon;
grant execute on function public.review_driver_application(uuid, boolean) to authenticated;
