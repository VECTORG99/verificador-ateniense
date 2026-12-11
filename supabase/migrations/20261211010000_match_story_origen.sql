-- Agrupar solo contra el articulo ORIGEN de cada story: comparar contra cualquier articulo agrupado
-- encadenaba hechos distintos (p. ej. "retiro AFP" y "polemica por empleo" compartian una nota).
create or replace function public.match_story(
  query_embedding extensions.vector(384),
  min_similarity float default 0.88,
  window_days int default 4
)
returns table (story_id uuid, similarity float)
language sql stable
set search_path = public, extensions
as $$
  select sa.story_id, 1 - (a.embedding <=> query_embedding) as similarity
  from public.articles a
  join public.story_articles sa on sa.article_id = a.id and sa.es_origen
  join public.stories s on s.id = sa.story_id
  where a.embedding is not null
    and s.created_at > now() - make_interval(days => window_days)
    and 1 - (a.embedding <=> query_embedding) >= min_similarity
  order by a.embedding <=> query_embedding
  limit 1;
$$;

revoke execute on function public.match_story(extensions.vector, float, int) from public, anon, authenticated;
