-- Згода на розсилку новин China Hi (галочка під номером телефону).
-- Поки вимкнено: PRIZE.newsOptIn = false у js/config.js і settings.news_optin_enabled = false.
-- Перед увімкненням: погодження клієнта, оновлений privacy/ (мета, строк зберігання, відкликання).

alter table settings add column if not exists news_optin_enabled boolean not null default false;

create table if not exists news_consent (
  user_id uuid primary key,
  phone text not null,
  given_at timestamptz not null default now()
);
alter table news_consent enable row level security;
revoke all on news_consent from anon, authenticated;
grant all on news_consent to service_role;

-- Записує згоду, лише коли розсилку увімкнено в settings. Повертає true, якщо записано.
create or replace function save_news_consent(p_user uuid, p_phone text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if not coalesce((select news_optin_enabled from settings limit 1), false) then
    return false;
  end if;
  insert into news_consent (user_id, phone) values (p_user, p_phone)
  on conflict (user_id) do update set phone = excluded.phone;
  return true;
end;
$$;

revoke execute on function save_news_consent(uuid, text) from public, anon, authenticated;
grant execute on function save_news_consent(uuid, text) to service_role;
