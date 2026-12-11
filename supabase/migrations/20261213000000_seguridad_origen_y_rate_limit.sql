-- Seguridad (auditoria 2026-12): medios verificados como unico origen permitido y limite de tasa.

-- 1) Medios verificados: curados por el equipo (semillas). Solo ellos pueden ser origen de un analisis
--    y la IA nunca cambia su ubicacion. Los creados automaticamente quedan en false.
alter table public.outlets add column if not exists verificado boolean not null default false;
update public.outlets set verificado = true
 where espectro is not null
   and espectro_senales::text not ilike '%Estimacion IA%';

-- 2) Limite de tasa para analyze-url. Las claves de IP llegan hasheadas con sal (nunca IP en claro).
create table public.rate_limit_events (
  id bigint generated always as identity primary key,
  bucket text not null,
  created_at timestamptz not null default now()
);
create index on public.rate_limit_events (bucket, created_at desc);
-- Solo service_role (salta RLS). RLS activo y sin politicas = denegado para anon/authenticated.
alter table public.rate_limit_events enable row level security;

create or replace function public.hit_rate_limit(p_bucket text, p_max int, p_window_seconds int)
returns boolean
language plpgsql
set search_path = public
as $$
declare
  n int;
begin
  -- Serializa por bucket para que dos peticiones simultaneas no superen el maximo.
  perform pg_advisory_xact_lock(hashtext(p_bucket));
  select count(*) into n from public.rate_limit_events
   where bucket = p_bucket and created_at > now() - make_interval(secs => p_window_seconds);
  if n >= p_max then
    return false;
  end if;
  insert into public.rate_limit_events (bucket) values (p_bucket);
  return true;
end;
$$;
revoke execute on function public.hit_rate_limit(text, int, int) from public, anon, authenticated;

select cron.schedule('ateniense-rate-limit-limpiar', '41 * * * *',
  $$delete from public.rate_limit_events where created_at < now() - interval '1 day'$$);
