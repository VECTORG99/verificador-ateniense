-- Derechos sobre datos personales (Ley 21.719): supresion, portabilidad y retencion de cuentas anonimas.

-- 1) Supresion: el usuario borra su propia cuenta de Auth. Las tablas privadas (user_saves,
--    user_outlet_ratings, user_settings, reading_events) tienen ON DELETE CASCADE hacia auth.users.
--    SECURITY DEFINER porque authenticated no puede escribir en auth.users; solo afecta a auth.uid().
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'no autenticado' using errcode = '42501';
  end if;
  delete from auth.users where id = uid;
end;
$$;
revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- 2) Portabilidad: todos los datos personales del usuario en JSON. SECURITY INVOKER: RLS limita cada
--    consulta a las filas del propio usuario aunque la funcion se llamara con otro contexto.
create or replace function public.export_my_data()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'exportado_en', now(),
    'cuenta', jsonb_build_object(
      'id', auth.uid(),
      'email', auth.jwt() ->> 'email',
      'anonima', coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false)
    ),
    'preferencias', (select to_jsonb(s) - 'user_id' from public.user_settings s where s.user_id = auth.uid()),
    'guardados', coalesce((
      select jsonb_agg(jsonb_build_object('story_id', g.story_id, 'titulo', st.titulo_neutral, 'guardado_en', g.created_at)
                       order by g.created_at)
        from public.user_saves g join public.stories st on st.id = g.story_id
       where g.user_id = auth.uid()), '[]'::jsonb),
    'ratings_de_medios', coalesce((
      select jsonb_agg(jsonb_build_object('medio', o.nombre, 'dominio', o.dominio,
                                          'espectro_personal', r.espectro_personal, 'actualizado_en', r.updated_at))
        from public.user_outlet_ratings r join public.outlets o on o.id = r.outlet_id
       where r.user_id = auth.uid()), '[]'::jsonb),
    'historial_de_lectura', coalesce((
      select jsonb_agg(jsonb_build_object('articulo', a.titulo, 'url', a.url, 'leido_en', e.ts) order by e.ts)
        from public.reading_events e join public.articles a on a.id = e.article_id
       where e.user_id = auth.uid()), '[]'::jsonb)
  );
$$;
revoke execute on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated;

-- 3) Retencion: cuentas anonimas ("probar sin cuenta") sin actividad por 30 dias se eliminan (y sus datos
--    por cascada). Las cuentas con email no se borran automaticamente.
select cron.schedule('ateniense-anonimos-limpiar', '23 4 * * *', $$
  delete from auth.users
   where is_anonymous
     and coalesce(last_sign_in_at, created_at) < now() - interval '30 days'
$$);
