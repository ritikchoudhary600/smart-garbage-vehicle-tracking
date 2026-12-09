create or replace function public.update_my_profile(p_full_name text, p_phone text)
returns public.profiles language plpgsql security definer set search_path = '' as $$
declare
  saved public.profiles;
begin
  if p_full_name is null or length(trim(p_full_name)) not between 1 and 120
     or length(trim(coalesce(p_phone, ''))) > 30 then
    raise exception 'Enter a name (up to 120 characters) and phone (up to 30 characters).';
  end if;
  update public.profiles set full_name = trim(p_full_name), phone = trim(coalesce(p_phone, ''))
    where id = auth.uid() and role in ('resident','driver') and status = 'active'
    returning * into saved;
  if not found then raise exception 'An active resident or driver account is required' using errcode='42501'; end if;
  return saved;
end $$;
revoke all on function public.update_my_profile(text,text) from public, anon;
grant execute on function public.update_my_profile(text,text) to authenticated;
