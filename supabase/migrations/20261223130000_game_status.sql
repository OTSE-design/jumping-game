-- Стан призів для гри: чи триває акція і на які суми ще є вільні коди.
-- Гра питає його в меню, щоб чесно сказати до початку, що коди закінчились.
create function public.game_status()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'over', now() > (select campaign_ends_at from settings),
    'amounts', coalesce((select jsonb_agg(amount order by amount)
      from (select distinct amount from bolt_codes where issued_at is null) s), '[]'::jsonb))
$$;
revoke all on function public.game_status() from public, anon, authenticated;
grant execute on function public.game_status() to service_role;
drop function public.bolt_best_amount(int);
