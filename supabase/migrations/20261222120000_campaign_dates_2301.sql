-- 22.12: власник переніс акцію на 23.12.2026–23.01.2027. Кінець — 23.01 23:59 за Києвом.
-- Уже видані непогашені коди продовжено до тієї ж дати. Застосовано в живій базі 22.12.
alter table settings alter column campaign_ends_at set default '2027-01-23 23:59:59+02';
update settings set campaign_ends_at = '2027-01-23 23:59:59+02';
update codes set expires_at = '2027-01-23 23:59:59+02'
  where expires_at = '2027-01-20 23:59:59+02' and used_at is null;
