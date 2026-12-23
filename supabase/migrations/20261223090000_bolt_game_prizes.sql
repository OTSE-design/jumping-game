-- Призи гри від Bolt Food (таблиця Bolt, 22–23.12): 1000 унікальних кодів 100 / 150 / 200 ₴.
-- Один номер телефону = один код на всю акцію. Код уже міг бути використаний у Bolt,
-- тому "замінити на кращий" не можна: видали — і все.
-- Вільний код = issued_at is null (а не user_id is null): якщо людина попросила видалити
-- свої дані, її код не має піти комусь іще.
drop index public.bolt_codes_free;
create index bolt_codes_free on public.bolt_codes (amount, created_at) where issued_at is null;

-- забіг можна обміняти на код будь-коли за акцію
alter table public.settings alter column claim_ttl set default '32 days';
update public.settings set claim_ttl = '32 days';

-- Найбільший приз, не більший за p_amount, на який ще є вільні коди (0 = кодів немає).
create function public.bolt_best_amount(p_amount int)
returns int language sql stable security definer set search_path = public as $$
  select coalesce(max(amount), 0) from bolt_codes where issued_at is null and amount <= p_amount
$$;

create function public.my_bolt_code(p_user uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce((select jsonb_build_object('code', code, 'amount', amount)
    from bolt_codes where user_id = p_user order by issued_at limit 1), '{}'::jsonb)
$$;

create function public.claim_bolt_code(p_run uuid, p_token text, p_user uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  cfg settings;
  r runs;
  b bolt_codes;
begin
  perform pg_advisory_xact_lock(hashtextextended('bolt:' || p_user::text, 0));
  select * into b from bolt_codes where user_id = p_user order by issued_at limit 1;
  if found then
    return jsonb_build_object('code', b.code, 'amount', b.amount, 'already', true);
  end if;

  select * into cfg from settings;
  select * into r from runs where id = p_run for update;
  if not found or r.token <> p_token or r.status = 'claimed' then
    return jsonb_build_object('error', 'run_missing');
  end if;
  if r.status <> 'finished' or coalesce(r.amount, 0) <= 0 then
    return jsonb_build_object('error', 'run_rejected');
  end if;
  if now() > cfg.campaign_ends_at then
    return jsonb_build_object('error', 'campaign_over');
  end if;
  if now() - r.finished_at > cfg.claim_ttl then
    return jsonb_build_object('error', 'run_expired');
  end if;

  select * into b from bolt_codes where issued_at is null and amount <= r.amount
   order by amount desc, created_at, code limit 1 for update skip locked;
  if not found then
    return jsonb_build_object('error', 'no_codes');
  end if;
  update bolt_codes set user_id = p_user, issued_at = now() where code = b.code;
  update runs set status = 'claimed', user_id = p_user, claimed_at = now() where id = r.id;
  return jsonb_build_object('code', b.code, 'amount', b.amount, 'already', false);
end $$;

drop function public.bolt_code_for(uuid, int);
create or replace function public.bolt_stock()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('amount', amount, 'free', free, 'issued', issued) order by amount), '[]'::jsonb)
  from (select amount, count(*) filter (where issued_at is null) free, count(*) filter (where issued_at is not null) issued
        from bolt_codes group by amount) s
$$;

revoke all on function public.bolt_best_amount(int), public.my_bolt_code(uuid), public.claim_bolt_code(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.bolt_best_amount(int), public.my_bolt_code(uuid), public.claim_bolt_code(uuid, text, uuid) to service_role;
