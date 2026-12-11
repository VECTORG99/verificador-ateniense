-- Ingesta automatica: feeds por medio, cola de URLs y tareas programadas (pg_cron + pg_net).
-- Los secretos (URL del proyecto y secreto de ingesta) viven en Supabase Vault, nunca en este archivo.

alter table public.outlets add column if not exists rss_url text;

update public.outlets o set rss_url = v.rss from (values
  ('latercera.com', 'https://www.latercera.com/arc/outboundfeeds/rss/?outputType=xml'),
  ('lacuarta.com', 'https://www.lacuarta.com/arc/outboundfeeds/rss/?outputType=xml'),
  ('df.cl', 'https://www.df.cl/noticias/site/list/port/rss.xml'),
  ('ex-ante.cl', 'https://www.ex-ante.cl/feed/'),
  ('biobiochile.cl', 'https://www.biobiochile.cl/static/google-news-sitemap.xml'),
  ('adnradio.cl', 'https://www.adnradio.cl/arc/outboundfeeds/rss/?outputType=xml'),
  ('publimetro.cl', 'https://www.publimetro.cl/arc/outboundfeeds/rss/?outputType=xml'),
  ('cooperativa.cl', 'https://www.cooperativa.cl/noticias/site/tax/port/all/rss_3___1.xml'),
  ('ciperchile.cl', 'https://www.ciperchile.cl/feed/'),
  ('theclinic.cl', 'https://www.theclinic.cl/feed/'),
  ('radio.uchile.cl', 'https://radio.uchile.cl/feed/'),
  ('interferencia.cl', 'https://interferencia.cl/rss.xml'),
  ('elciudadano.com', 'https://www.elciudadano.com/feed/'),
  ('elsiglo.cl', 'https://elsiglo.cl/feed/')
) as v(dominio, rss)
where o.dominio = v.dominio;

create table public.ingest_queue (
  id bigint generated always as identity primary key,
  url text not null unique,
  outlet_id uuid references public.outlets(id) on delete set null,
  titulo text,
  publicado_en timestamptz,
  estado text not null default 'pendiente'
    check (estado in ('pendiente', 'procesando', 'listo', 'error', 'descartado')),
  intentos int not null default 0,
  error text,
  story_id uuid references public.stories(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.ingest_queue (estado, publicado_en desc);

-- Solo el backend (service_role, que salta RLS) usa la cola. RLS activo y sin politicas = acceso denegado
-- para anon y authenticated (decision explicita).
alter table public.ingest_queue enable row level security;

-- Toma hasta n items pendientes (o "procesando" colgados > 10 min) de forma segura ante concurrencia.
create or replace function public.claim_ingest(n int default 2)
returns setof public.ingest_queue
language sql
set search_path = public
as $$
  update public.ingest_queue q
     set estado = 'procesando', intentos = q.intentos + 1, updated_at = now()
   where q.id in (
     select id from public.ingest_queue
      where (estado = 'pendiente')
         or (estado = 'procesando' and updated_at < now() - interval '10 minutes')
      order by publicado_en desc nulls last
      limit n
      for update skip locked
   )
  returning q.*;
$$;
revoke execute on function public.claim_ingest(int) from public, anon, authenticated;

-- Tareas programadas
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

create or replace function public.call_ingest(paso text)
returns bigint
language sql
security definer
set search_path = public, extensions
as $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url')
           || '/functions/v1/ingest-news?paso=' || paso,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-ingest-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'ingest_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000
  );
$$;
revoke execute on function public.call_ingest(text) from public, anon, authenticated;

select cron.schedule('ateniense-descubrir', '*/15 * * * *', $$select public.call_ingest('descubrir')$$);
select cron.schedule('ateniense-procesar', '*/2 * * * *', $$select public.call_ingest('procesar')$$);
-- Limpieza: descartar pendientes de mas de 24 h y borrar historial de cola de mas de 7 dias.
select cron.schedule('ateniense-limpiar', '17 * * * *', $$
  update public.ingest_queue set estado = 'descartado', updated_at = now()
   where estado = 'pendiente' and created_at < now() - interval '24 hours';
  delete from public.ingest_queue where created_at < now() - interval '7 days';
$$);
