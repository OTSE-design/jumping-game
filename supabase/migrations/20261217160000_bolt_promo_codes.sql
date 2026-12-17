-- Промокоди Bolt Food для гри.
--
-- Bolt дає таблицю унікальних кодів. Гра видає гравцю один такий код разом із нашим
-- (наш — для закладу, Bolt — для застосунку Bolt Food). Поки таблиця порожня, гра працює як раніше.
--
-- amount: сума коду, якщо Bolt робить окремі коди на 100/200/300/400/500 ₴.
--         null — код підходить для будь-якої суми (одна знижка для всіх).
-- settings.bolt_codes_per_user: скільки кодів Bolt може отримати один номер за всю акцію
--         (1 = один на людину; null = новий код щоразу, коли людина отримує кращий наш код).

create table public.bolt_codes (
  code text primary key,
  amount int check (amount is null or amount > 0),
  user_id uuid references auth.users (id) on delete set null,
  issued_at timestamptz,
  created_at timestamptz not null default now()
);
create index bolt_codes_free on public.bolt_codes (amount, created_at) where user_id is null;
create index bolt_codes_user on public.bolt_codes (user_id, issued_at desc);

alter table public.bolt_codes enable row level security;
revoke all on public.bolt_codes from anon, authenticated;
grant all on public.bolt_codes to service_role;

alter table public.settings add column bolt_codes_per_user int default 1;

-- Код Bolt для людини, у якої щойно з'явився (або вже є) наш код на p_amount ₴.
-- Повторний виклик не роздає нових кодів: повертає вже виданий, якщо він підходить.
create function public.bolt_code_for(p_user uuid, p_amount int)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  cfg settings;
  b bolt_codes;
  n int;
begin
  perform pg_advisory_xact_lock(hashtextextended('bolt:' || p_user::text, 0));
  select * into cfg from settings;

  -- уже виданий код, не гірший за потрібну суму
  select * into b from bolt_codes
   where user_id = p_user and (amount is null or amount >= p_amount)
   order by issued_at desc limit 1;
  if found then
    return jsonb_build_object('code', b.code, 'amount', b.amount);
  end if;

  select count(*) into n from bolt_codes where user_id = p_user;
  if cfg.bolt_codes_per_user is null or n < cfg.bolt_codes_per_user then
    select * into b from bolt_codes
     where user_id is null and (amount = p_amount or amount is null)
     order by amount nulls last, created_at
     limit 1 for update skip locked;
    if found then
      update bolt_codes set user_id = p_user, issued_at = now() where code = b.code;
      return jsonb_build_object('code', b.code, 'amount', b.amount);
    end if;
  end if;

  -- нових кодів немає або ліміт на людину вичерпано: показуємо останній виданий, якщо був
  select * into b from bolt_codes where user_id = p_user order by issued_at desc limit 1;
  if found then
    return jsonb_build_object('code', b.code, 'amount', b.amount);
  end if;
  return null;
end $$;

-- Скільки кодів Bolt лишилось (для власника).
create function public.bolt_stock()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('amount', amount, 'free', free, 'issued', issued) order by amount nulls first), '[]'::jsonb)
  from (
    select amount, count(*) filter (where user_id is null) free, count(*) filter (where user_id is not null) issued
    from bolt_codes group by amount
  ) s
$$;

revoke all on function public.bolt_code_for(uuid, int) from public, anon, authenticated;
revoke all on function public.bolt_stock() from public, anon, authenticated;
grant execute on function public.bolt_code_for(uuid, int) to service_role;
grant execute on function public.bolt_stock() to service_role;
