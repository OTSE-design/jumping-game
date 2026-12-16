-- Система знижок для гри "Стрибай!"
--
-- Таблиці:
--   settings — налаштування акції (один рядок): дата завершення, ліміти
--   runs     — забіги: старт фіксує сервер, фініш перевіряє серверна функція (перепрограє гру)
--   codes    — промокоди: active → used | replaced | (прострочений, коли минув expires_at)
--   staff    — хто може погашати коди (staff) і бачити статистику (admin)
--   events   — анонімна аналітика: visit / play / finish
--
-- Захист: Row Level Security увімкнено на всіх таблицях. З браузера (ключ publishable)
-- можна лише ДОДАВАТИ події в events. Усе інше — тільки через серверні функції (secret key).

create extension if not exists pgcrypto with schema extensions;

-- ---------- Налаштування ----------
create table public.settings (
  id boolean primary key default true check (id),
  campaign_ends_at timestamptz not null default '2027-01-06 23:59:59+02', -- Водохреще, кінець дня за Києвом
  min_realtime_ratio numeric not null default 0.9,    -- реальний час гри ≥ 90% від часу в записі (захист від прискорення)
  run_ttl interval not null default '3 hours',        -- забіг треба завершити за 3 год від старту
  claim_ttl interval not null default '7 days',       -- отримати код за перевірений забіг можна протягом 7 днів
  max_starts_per_ip_hour int not null default 120,    -- захист від ботів, що масово стартують забіги
  max_codes_per_phone_day int,                        -- null = без ліміту
  max_payout_per_day int                              -- null = без ліміту (сума знижок, ₴, за день по всій акції)
);
insert into public.settings default values;

-- ---------- Забіги ----------
create table public.runs (
  id uuid primary key default gen_random_uuid(),
  token text not null,
  device text,
  source text,
  ip_hash text,
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'started' check (status in ('started', 'finished', 'rejected', 'claimed')),
  reject_reason text,
  points int,
  amount int,
  sim_seconds numeric,
  attempts jsonb,                                     -- записи натискань, для розбору спірних випадків
  user_id uuid references auth.users (id) on delete set null,
  claimed_at timestamptz
);
create index runs_ip_recent on public.runs (ip_hash, created_at);
create index runs_created on public.runs (created_at);

-- ---------- Промокоди ----------
create table public.codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  user_id uuid not null references auth.users (id) on delete restrict,
  phone text not null,
  run_id uuid not null unique references public.runs (id),
  amount int not null check (amount > 0),
  status text not null default 'active' check (status in ('active', 'used', 'replaced')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  replaced_by uuid references public.codes (id),
  used_at timestamptz,
  used_by uuid references auth.users (id),
  used_channel text check (used_channel in ('venue', 'bolt')),
  used_note text
);
-- Головне правило: у людини одночасно не більше одного активного коду.
create unique index codes_one_active_per_user on public.codes (user_id) where status = 'active';
create index codes_phone on public.codes (phone);
create index codes_created on public.codes (created_at);

-- ---------- Персонал ----------
create table public.staff (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null,
  venue text,
  role text not null default 'staff' check (role in ('staff', 'admin')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- ---------- Аналітика ----------
create table public.events (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  name text not null check (name in ('visit', 'play', 'finish')),
  device text check (char_length(device) <= 64),
  source text check (char_length(source) <= 40),
  props jsonb check (pg_column_size(props) < 1000)
);
create index events_at on public.events (at);

-- ---------- Доступи ----------
alter table public.settings enable row level security;
alter table public.runs enable row level security;
alter table public.codes enable row level security;
alter table public.staff enable row level security;
alter table public.events enable row level security;

revoke all on public.settings, public.runs, public.codes, public.staff, public.events from anon, authenticated;
grant all on public.settings, public.runs, public.codes, public.staff, public.events to service_role;
grant insert (name, device, source, props) on public.events to anon, authenticated;
create policy "anyone can add an analytics event" on public.events for insert to anon, authenticated with check (true);

-- ---------- Функції (викликає лише сервер: service_role) ----------

-- Номер для персоналу: 380671234567 → +380 67 ••• •• 67
create function public.mask_phone(p text) returns text language sql immutable as $$
  select case when p is null or length(p) < 6 then p
    else '+' || substr(p, 1, 3) || ' ' || substr(p, 4, 2) || ' ••• •• ' || right(p, 2) end
$$;

create function public.new_code_text() returns text language plpgsql as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; -- без 0/O/1/I
  b bytea := extensions.gen_random_bytes(8);
  s text := '';
begin
  for i in 0..7 loop
    s := s || substr(alphabet, (get_byte(b, i) % 32) + 1, 1);
  end loop;
  return 'JG-' || substr(s, 1, 4) || '-' || substr(s, 5, 4);
end $$;

create function public.start_run(p_device text, p_source text, p_ip_hash text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  cfg settings;
  n int;
  r runs;
begin
  select * into cfg from settings;
  if now() > cfg.campaign_ends_at then
    return jsonb_build_object('error', 'campaign_over');
  end if;
  select count(*) into n from runs where ip_hash = p_ip_hash and created_at > now() - interval '1 hour';
  if n >= cfg.max_starts_per_ip_hour then
    return jsonb_build_object('error', 'too_many');
  end if;
  insert into runs (token, device, source, ip_hash)
  values (encode(extensions.gen_random_bytes(18), 'hex'), left(p_device, 64), left(p_source, 40), p_ip_hash)
  returning * into r;
  return jsonb_build_object('run_id', r.id, 'token', r.token);
end $$;

-- Бали рахує серверна функція (перепрограє гру); тут — перевірка часу і стану забігу.
create function public.finish_run(p_run uuid, p_token text, p_points int, p_amount int,
                                  p_sim_seconds numeric, p_attempts jsonb, p_reject text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  cfg settings;
  r runs;
  elapsed numeric;
begin
  select * into cfg from settings;
  select * into r from runs where id = p_run for update;
  if not found or r.token <> p_token then
    return jsonb_build_object('error', 'run_missing');
  end if;
  if r.status in ('finished', 'claimed') then
    return jsonb_build_object('points', r.points, 'amount', r.amount);
  end if;
  if r.status = 'rejected' then
    return jsonb_build_object('error', 'run_rejected');
  end if;
  if now() - r.created_at > cfg.run_ttl then
    update runs set status = 'rejected', reject_reason = 'expired', finished_at = now() where id = r.id;
    return jsonb_build_object('error', 'run_expired');
  end if;
  elapsed := extract(epoch from now() - r.created_at);
  if p_reject is null and elapsed < p_sim_seconds * cfg.min_realtime_ratio then
    p_reject := 'too_fast';
  end if;
  if p_reject is not null then
    update runs set status = 'rejected', reject_reason = p_reject, finished_at = now(),
      attempts = p_attempts, sim_seconds = p_sim_seconds where id = r.id;
    return jsonb_build_object('error', 'run_rejected');
  end if;
  update runs set status = 'finished', finished_at = now(), points = p_points, amount = p_amount,
    sim_seconds = p_sim_seconds, attempts = p_attempts where id = r.id;
  return jsonb_build_object('points', p_points, 'amount', p_amount);
end $$;

-- Видача коду. Правило "діє кращий": якщо активний код уже не гірший — новий не створюємо.
create function public.claim_code(p_run uuid, p_token text, p_user uuid, p_phone text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  cfg settings;
  r runs;
  cur codes;
  nc codes;
  today_start timestamptz := date_trunc('day', now() at time zone 'Europe/Kyiv') at time zone 'Europe/Kyiv';
  n int;
  paid int;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user::text, 0));
  select * into cfg from settings;
  select * into r from runs where id = p_run for update;
  if not found or r.token <> p_token then
    return jsonb_build_object('error', 'run_missing');
  end if;

  -- активний код людини (прострочений вважаємо неактивним)
  select * into cur from codes where user_id = p_user and status = 'active' and expires_at > now();

  if r.status = 'claimed' then
    if r.user_id = p_user and cur.id is not null then
      return jsonb_build_object('code', cur.code, 'amount', cur.amount, 'expires_at', cur.expires_at, 'kept_better', cur.run_id <> r.id);
    end if;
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

  if cur.id is not null and cur.amount >= r.amount then
    update runs set status = 'claimed', user_id = p_user, claimed_at = now() where id = r.id;
    return jsonb_build_object('code', cur.code, 'amount', cur.amount, 'expires_at', cur.expires_at, 'kept_better', true);
  end if;

  if cfg.max_codes_per_phone_day is not null then
    select count(*) into n from codes where user_id = p_user and created_at >= today_start;
    if n >= cfg.max_codes_per_phone_day then
      return jsonb_build_object('error', 'daily_limit');
    end if;
  end if;
  if cfg.max_payout_per_day is not null then
    select coalesce(sum(amount), 0) into paid from codes where created_at >= today_start and status <> 'replaced';
    if paid + r.amount > cfg.max_payout_per_day then
      return jsonb_build_object('error', 'daily_limit');
    end if;
  end if;

  -- прострочені "активні" коди більше не заважають; старий код поступається новому, кращому
  update codes set status = 'replaced' where user_id = p_user and status = 'active' and expires_at <= now();
  if cur.id is not null then
    update codes set status = 'replaced' where id = cur.id;
  end if;

  for attempt in 1..5 loop
    begin
      insert into codes (code, user_id, phone, run_id, amount, expires_at)
      values (new_code_text(), p_user, p_phone, r.id, r.amount, cfg.campaign_ends_at)
      returning * into nc;
      exit;
    exception when unique_violation then
      if attempt = 5 then raise; end if; -- збіг тексту коду (дуже рідко) — пробуємо ще раз
    end;
  end loop;
  if cur.id is not null then
    update codes set replaced_by = nc.id where id = cur.id;
  end if;
  update runs set status = 'claimed', user_id = p_user, claimed_at = now() where id = r.id;
  return jsonb_build_object('code', nc.code, 'amount', nc.amount, 'expires_at', nc.expires_at, 'kept_better', false);
end $$;

create function public.my_code(p_user uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(
    (select jsonb_build_object('code', code, 'amount', amount, 'expires_at', expires_at)
       from codes where user_id = p_user and status = 'active' and expires_at > now()),
    '{}'::jsonb)
$$;

-- ---------- Для персоналу ----------
create function public.code_info(c codes) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'code', c.code,
    'amount', c.amount,
    'status', case when c.status = 'active' and c.expires_at <= now() then 'expired' else c.status end,
    'phone', mask_phone(c.phone),
    'created_at', c.created_at,
    'expires_at', c.expires_at,
    'used_at', c.used_at,
    'used_channel', c.used_channel,
    'used_note', c.used_note,
    'used_by', (select display_name from staff where user_id = c.used_by),
    -- якщо цей код замінено або використано — який код у людини діє зараз (для підтримки)
    'active_code', (select jsonb_build_object('code', a.code, 'amount', a.amount, 'expires_at', a.expires_at)
                      from codes a where a.user_id = c.user_id and a.status = 'active' and a.expires_at > now() and a.id <> c.id)
  )
$$;

create function public.lookup_code(p_code text)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce((select code_info(c) from codes c where c.code = upper(trim(p_code))), '{}'::jsonb)
$$;

create function public.redeem_code(p_code text, p_staff uuid, p_channel text, p_note text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  c codes;
begin
  select * into c from codes where code = upper(trim(p_code)) for update;
  if not found then
    return jsonb_build_object('error', 'not_found');
  end if;
  if c.status <> 'active' or c.expires_at <= now() then
    return jsonb_build_object('error', 'not_active', 'info', code_info(c));
  end if;
  update codes set status = 'used', used_at = now(), used_by = p_staff,
    used_channel = coalesce(p_channel, 'venue'), used_note = left(p_note, 200)
  where id = c.id returning * into c;
  return jsonb_build_object('ok', true, 'info', code_info(c));
end $$;

create function public.codes_by_phone(p_phone text)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(code_info(c) order by c.created_at desc), '[]'::jsonb)
  from codes c where c.phone = regexp_replace(p_phone, '\D', '', 'g')
$$;

-- Воронка по днях (за Києвом).
create function public.funnel(p_days int default 30)
returns jsonb language sql stable security definer set search_path = public as $$
  with days as (
    select generate_series((now() at time zone 'Europe/Kyiv')::date - (p_days - 1), (now() at time zone 'Europe/Kyiv')::date, '1 day')::date d
  )
  select jsonb_agg(jsonb_build_object(
    'day', d,
    'visitors', (select count(distinct device) from events where name = 'visit' and (at at time zone 'Europe/Kyiv')::date = d),
    'players',  (select count(distinct device) from runs where (created_at at time zone 'Europe/Kyiv')::date = d),
    'runs',     (select count(*) from runs where (created_at at time zone 'Europe/Kyiv')::date = d),
    'finished', (select count(*) from runs where status in ('finished', 'claimed') and (finished_at at time zone 'Europe/Kyiv')::date = d),
    'rejected', (select count(*) from runs where status = 'rejected' and (finished_at at time zone 'Europe/Kyiv')::date = d),
    'registered', (select count(*) from auth.users where (created_at at time zone 'Europe/Kyiv')::date = d
                     and id not in (select user_id from staff)),
    'codes',    (select count(*) from codes where (created_at at time zone 'Europe/Kyiv')::date = d),
    'codes_sum', (select coalesce(sum(amount), 0) from codes where (created_at at time zone 'Europe/Kyiv')::date = d),
    'used',     (select count(*) from codes where status = 'used' and (used_at at time zone 'Europe/Kyiv')::date = d),
    'used_sum', (select coalesce(sum(amount), 0) from codes where status = 'used' and (used_at at time zone 'Europe/Kyiv')::date = d)
  ) order by d desc) from days
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'mask_phone(text)', 'new_code_text()', 'start_run(text,text,text)',
    'finish_run(uuid,text,int,int,numeric,jsonb,text)', 'claim_code(uuid,text,uuid,text)', 'my_code(uuid)',
    'code_info(codes)', 'lookup_code(text)', 'redeem_code(text,uuid,text,text)', 'codes_by_phone(text)', 'funnel(int)'
  ] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
