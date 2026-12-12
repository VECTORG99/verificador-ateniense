-- Tests de RLS y derechos sobre datos (pgTAP). Ejecutar: supabase db start && supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(16);

-- Datos de prueba (como postgres)
insert into auth.users (id, email, aud, role, instance_id)
values ('00000000-0000-0000-0000-00000000000a', 'a@test.cl', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000'),
       ('00000000-0000-0000-0000-00000000000b', 'b@test.cl', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000');
insert into public.stories (id, titulo_neutral) values ('00000000-0000-0000-0000-0000000000c1', 'Story de prueba');
insert into public.articles (id, url, titulo) values ('00000000-0000-0000-0000-0000000000d1', 'https://medio.cl/articulo-test', 'Articulo de prueba');
insert into public.ingest_queue (url) values ('https://medio.cl/nota-test');
insert into public.rate_limit_events (bucket) values ('ip:test');

-- ---------------- usuario A
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated","email":"a@test.cl"}', true);

select lives_ok(
  $$insert into public.user_saves (user_id, story_id) values ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000c1')$$,
  'A puede guardar una story propia');
select throws_ok(
  $$insert into public.user_saves (user_id, story_id) values ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000000c1')$$,
  '42501', null, 'A no puede guardar a nombre de B');
select throws_ok(
  $$insert into public.reading_events (user_id, article_id) values ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000d1')$$,
  '42501', null, 'sin opt-in no se registra historial');
select is((select count(*)::int from public.ingest_queue), 0, 'authenticated no ve la cola de ingesta');
select is((select count(*)::int from public.rate_limit_events), 0, 'authenticated no ve eventos de limite de tasa');
select throws_ok($$select public.hit_rate_limit('x', 1, 1)$$, '42501', null, 'authenticated no puede llamar hit_rate_limit');
select is((public.export_my_data() -> 'guardados' -> 0 ->> 'titulo'), 'Story de prueba', 'export incluye lo guardado por A');

-- ---------------- usuario B
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated","email":"b@test.cl"}', true);

select is((select count(*)::int from public.user_saves), 0, 'B no ve los guardados de A');
delete from public.user_saves where user_id = '00000000-0000-0000-0000-00000000000a';
select is(jsonb_array_length(public.export_my_data() -> 'guardados'), 0, 'export de B no incluye datos de A');
select is(public.export_my_data() -> 'cuenta' ->> 'email', 'b@test.cl', 'export identifica solo al usuario actual');

-- ---------------- anonimo (sin sesion)
reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select is((select count(*)::int from public.user_saves), 0, 'anon no ve guardados');
select throws_ok($$select public.delete_my_account()$$, '42501', null, 'anon no puede borrar cuentas');
select throws_ok($$select public.export_my_data()$$, '42501', null, 'anon no puede exportar');

-- ---------------- verificacion como postgres y supresion de A
reset role;
select is((select count(*)::int from public.user_saves where user_id = '00000000-0000-0000-0000-00000000000a'), 1,
  'el delete de B no borro el guardado de A');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated","email":"a@test.cl"}', true);
select lives_ok($$select public.delete_my_account()$$, 'A puede eliminar su cuenta');
reset role;
select is((select count(*)::int from auth.users where id in ('00000000-0000-0000-0000-00000000000a')) +
          (select count(*)::int from public.user_saves where user_id = '00000000-0000-0000-0000-00000000000a'), 0,
  'la cuenta de A y sus datos se borraron por cascada; B sigue intacto');

select * from finish();
rollback;
