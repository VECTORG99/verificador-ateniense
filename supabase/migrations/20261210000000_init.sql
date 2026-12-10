-- Verificador Ateniense: esquema inicial
-- Regla: clasificamos ARTICULOS y MEDIOS, nunca personas (Ley 21.719).

create extension if not exists vector with schema extensions;

-- ===================== MEDIOS =====================
create table public.outlets (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  dominio text not null unique,
  propietario text,
  tipo_propiedad text check (tipo_propiedad in ('conglomerado','familia/individuo','estatal','independiente','universitario','otro')),
  linea_editorial_declarada text,
  espectro numeric check (espectro between -2 and 2),
  espectro_senales jsonb not null default '[]'::jsonb,
  logo_url text,
  created_at timestamptz not null default now()
);

-- ===================== AUTORES (solo dato profesional) =====================
create table public.authors (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  outlet_id uuid not null references public.outlets(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (nombre, outlet_id)
);

-- ===================== ARTICULOS =====================
create table public.articles (
  id uuid primary key default gen_random_uuid(),
  url text not null unique,
  outlet_id uuid references public.outlets(id) on delete set null,
  author_id uuid references public.authors(id) on delete set null,
  titulo text not null,
  extracto text check (char_length(extracto) <= 300),
  publicado_en timestamptz,
  embedding extensions.vector(384), -- gte-small (modelo integrado de Edge Functions)
  created_at timestamptz not null default now()
);
create index on public.articles (outlet_id);
create index on public.articles (author_id);

-- ===================== STORIES =====================
create table public.stories (
  id uuid primary key default gen_random_uuid(),
  titulo_neutral text not null,
  resumen_neutral text,
  coincidencias jsonb not null default '[]'::jsonb,
  diferencias jsonb not null default '[]'::jsonb,
  punto_ciego text,
  source_url text,
  created_at timestamptz not null default now()
);
create index on public.stories (created_at desc);

create table public.story_articles (
  story_id uuid not null references public.stories(id) on delete cascade,
  article_id uuid not null references public.articles(id) on delete cascade,
  es_origen boolean not null default false,
  primary key (story_id, article_id)
);
create index on public.story_articles (article_id);

-- ===================== ANALISIS =====================
create table public.analyses (
  id uuid primary key default gen_random_uuid(),
  article_id uuid not null unique references public.articles(id) on delete cascade,
  tono text check (tono in ('neutral','favorable','critico','mixto')),
  tono_hacia text,
  encuadre text,
  lenguaje_cargado jsonb not null default '[]'::jsonb,
  titulo_enganoso boolean not null default false,
  titulo_evidencia jsonb,
  cifras jsonb not null default '[]'::jsonb,
  omisiones jsonb not null default '[]'::jsonb,
  modelo text,
  created_at timestamptz not null default now()
);

-- ===================== DATOS PRIVADOS DEL USUARIO =====================
create table public.user_saves (
  user_id uuid not null references auth.users(id) on delete cascade,
  story_id uuid not null references public.stories(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, story_id)
);

create table public.user_outlet_ratings (
  user_id uuid not null references auth.users(id) on delete cascade,
  outlet_id uuid not null references public.outlets(id) on delete cascade,
  espectro_personal numeric not null check (espectro_personal between -2 and 2),
  updated_at timestamptz not null default now(),
  primary key (user_id, outlet_id)
);

create table public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  historial_opt_in boolean not null default false,
  updated_at timestamptz not null default now()
);

create table public.reading_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  article_id uuid not null references public.articles(id) on delete cascade,
  ts timestamptz not null default now()
);
create index on public.reading_events (user_id, ts desc);

-- ===================== RLS =====================
alter table public.outlets enable row level security;
alter table public.authors enable row level security;
alter table public.articles enable row level security;
alter table public.stories enable row level security;
alter table public.story_articles enable row level security;
alter table public.analyses enable row level security;
alter table public.user_saves enable row level security;
alter table public.user_outlet_ratings enable row level security;
alter table public.user_settings enable row level security;
alter table public.reading_events enable row level security;

-- Lectura publica del contenido (escritura solo service_role, que salta RLS)
create policy "lectura publica" on public.outlets for select to anon, authenticated using (true);
create policy "lectura publica" on public.authors for select to anon, authenticated using (true);
create policy "lectura publica" on public.articles for select to anon, authenticated using (true);
create policy "lectura publica" on public.stories for select to anon, authenticated using (true);
create policy "lectura publica" on public.story_articles for select to anon, authenticated using (true);
create policy "lectura publica" on public.analyses for select to anon, authenticated using (true);

-- Datos privados: solo el dueno
create policy "dueno lee" on public.user_saves for select to authenticated using ((select auth.uid()) = user_id);
create policy "dueno inserta" on public.user_saves for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "dueno borra" on public.user_saves for delete to authenticated using ((select auth.uid()) = user_id);

create policy "dueno lee" on public.user_outlet_ratings for select to authenticated using ((select auth.uid()) = user_id);
create policy "dueno inserta" on public.user_outlet_ratings for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "dueno actualiza" on public.user_outlet_ratings for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "dueno borra" on public.user_outlet_ratings for delete to authenticated using ((select auth.uid()) = user_id);

create policy "dueno lee" on public.user_settings for select to authenticated using ((select auth.uid()) = user_id);
create policy "dueno inserta" on public.user_settings for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "dueno actualiza" on public.user_settings for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "dueno borra" on public.user_settings for delete to authenticated using ((select auth.uid()) = user_id);

create policy "dueno lee" on public.reading_events for select to authenticated using ((select auth.uid()) = user_id);
-- solo se puede insertar si el usuario activo el opt-in
create policy "dueno inserta con opt-in" on public.reading_events for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.user_settings s where s.user_id = (select auth.uid()) and s.historial_opt_in)
  );
create policy "dueno borra" on public.reading_events for delete to authenticated using ((select auth.uid()) = user_id);

-- ===================== REALTIME (/sala) =====================
alter publication supabase_realtime add table public.stories;
alter publication supabase_realtime add table public.story_articles;
