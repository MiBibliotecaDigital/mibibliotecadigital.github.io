revoke execute on function public.admin_manage_profile(
  uuid, text, text, text, text, boolean
) from anon, authenticated;

revoke execute on function public.admin_manage_profile(
  uuid, text, text, text, text, boolean, text
) from anon, authenticated;
