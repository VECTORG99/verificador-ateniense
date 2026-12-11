# AGENTS.md — Verificador Ateniense

Instrucciones para cualquier agente (Claude Code, Codex, Devin, Hermes, etc.) o persona que trabaje en este
repositorio. Este repo adopta **A-Dev** (https://github.com/scanalesespinoza/adev).

## Orden de lectura

1. [`ADEV.md`](ADEV.md): los 13 principios centrales de A-Dev. Copia sincronizada con upstream; no la
   edites localmente. Para actualizarla, copiala desde upstream en un PR propio.
2. Este archivo: perfil, overlays y reglas propias del proyecto (capa "project instructions").
3. Practicas upstream que aplican a todo cambio:
   [engineering-baseline](https://github.com/scanalesespinoza/adev/blob/main/practices/engineering-baseline.md),
   [delivery-defaults](https://github.com/scanalesespinoza/adev/blob/main/practices/delivery-defaults.md),
   [data-protection](https://github.com/scanalesespinoza/adev/blob/main/practices/data-protection.md).
4. [`docs/seguridad/`](docs/seguridad/): reportes de auditoria y el origen de las reglas de seguridad.

Precedencia (de mayor a menor): seguridad y restricciones de plataforma → objetivo explicito de la persona
→ `ADEV.md` → este archivo y sus overlays → skill seleccionada → defaults. Una capa inferior puede
especializar una superior, nunca debilitarla en silencio. Si chocan, detente y pregunta.

## Perfil y overlays activos

- **Perfil `standard`:**
  - R0 lectura y R1 escritura local reversible: autonomo dentro del alcance.
  - R2 destructivo (borrar datos, ramas, archivos ajenos): aprobacion explicita para ese objetivo.
  - R3 efecto externo (push, abrir/mergear PR, deploy, `supabase db push`, secretos, configuracion de
    Supabase/Vercel/GitHub): aprobacion explicita para esa accion. Cargar este archivo no otorga permisos.
- **Overlay `web-product`:** todo cambio en vistas, textos visibles o rutas publicas actualiza o crea tests
  del comportamiento afectado en la misma iteracion.
- **Overlay del proyecto:** las reglas de producto y de seguridad de abajo.

## Flujo de entrega

1. Aclara resultado, criterios de aceptacion, alcance y autoridad. Si hay issue, es la fuente de verdad;
   el trabajo nuevo descubierto se convierte en un issue nuevo, no en una rama mas ancha.
2. Inspecciona antes de cambiar: `git status`, rama actual, `git fetch`. Preserva cambios locales ajenos.
3. Una rama nueva por objetivo desde `main` actualizado: `feat/`, `fix/`, `chore/`, `docs/`, `test/`.
4. Commits atomicos con Conventional Commits en espanol (`feat:`, `fix:`, `chore:`, `docs:`, `test:`).
5. **Nada llega a `main` sin pull request con el check `CI / check` en verde.** `main` esta protegida: sin
   push directo ni force-push, tambien para administradores.
6. Antes de abrir el PR: `pnpm lint`, `pnpm test` y `pnpm build` en verde, y la
   [revision de seguridad del diff](#revision-de-seguridad-antes-de-cada-pr). Completa la plantilla de PR.
7. Tras el merge: despliega solo con aprobacion y en este orden: migraciones → secretos nuevos → Edge
   Functions → web. Verifica en produccion por el camino real del usuario (pegar un link en
   https://verificador-ateniense.vercel.app y abrir la story) y borra la rama.
8. Si algo se rompe en produccion: detener trabajo nuevo, volver a un estado conocido y abrir un PR
   correctivo con causa raiz y prevencion.

## Comandos

| Que | Comando |
| --- | --- |
| Instalar | `pnpm install` |
| Desarrollo | `pnpm dev` |
| Lint | `pnpm lint` |
| Tests (`supabase/functions/_shared` y `lib`, Node `--test`) | `pnpm test` |
| Build | `pnpm build` |
| Advisors de Supabase (seguridad) | `supabase db advisors --remote` |
| Migraciones (R3) | `supabase db push --remote` |
| Edge Functions (R3) | `supabase functions deploy analyze-url ingest-news --no-verify-jwt` |
| Deploy web (R3) | `vercel deploy --prod` |
| Pausar la ingesta automatica (R3) | `select cron.unschedule('ateniense-descubrir'); select cron.unschedule('ateniense-procesar');` |

## Mapa del repo

- `app/`: rutas Next.js (`/`, `/story/[id]`, `/medio/[dominio]`, `/autor/[id]`, `/cuenta`, `/sala`,
  `/metodologia`, `/auth/*`) y la API publica de solo lectura `GET /api/noticias`.
- `components/`: UI (barra de espectro, tarjetas por articulo, formularios).
- `lib/`: clientes Supabase (`@supabase/ssr`), tipos/tramos del espectro y forma publica de la API.
- `supabase/migrations/`: **unica** fuente del esquema. Nunca cambies el esquema desde el dashboard.
- `supabase/functions/_shared/`: codigo comun de las Edge Functions y sus tests. No usa APIs de Deno para
  poder testearlo con Node; mantenlo asi.
  - `security.ts`: controles de seguridad (URLs salientes, acceso a IA, limite de tasa, contenido no
    confiable, citas obligatorias). **Todo control nuevo va aqui y con test.**
  - `extract.ts`, `feeds.ts`, `llm.ts`, `schemas.ts`, `pipeline.ts`: extraccion, feeds, IA y agrupacion.
- `supabase/functions/analyze-url/`: endpoint publico que analiza una URL.
- `supabase/functions/ingest-news/`: ingesta automatica desde feeds de medios (llamada solo por pg_cron con
  `x-ingest-secret`).
- `docs/seguridad/`: reportes de auditoria.

## Reglas del producto (no negociables)

1. **Clasificar medios y articulos, nunca personas.** Ley 21.719: las opiniones politicas son dato
   sensible. La ficha de periodista solo muestra firma, medio y articulos (titulo, fecha, link).
2. **No republicar:** solo titulo, extracto de maximo 300 caracteres, analisis propio y link al original.
3. **Toda conclusion de la IA** lleva cita textual **que existe literalmente en el articulo** y lenguaje
   prudente ("posible titulo enganoso"). La IA sugiere, el lector decide. Cada salida del LLM se valida
   contra su JSON schema: un reintento y luego un error amigable.
4. **Espectro transparente:** cada ubicacion muestra sus senales con fuente; lo desconocido es "sin dato",
   nunca inventado. El usuario puede discrepar con su rating personal.
5. **Privacidad:** el historial de lectura es opt-in, privado por RLS y borrable.
6. **Una noticia, una story:** cache por URL canonica normalizada y agrupacion por similitud de embedding
   contra el articulo origen de cada story (`match_story`).
7. **Costo de IA acotado:** la IA solo corre para usuarios en `ALLOWED_EMAILS`, si `AI_ENABLED` no es
   `false` y dentro del limite de tasa. La ingesta automatica no usa IA salvo `INGEST_USE_AI=true`. Sin IA
   el producto sigue funcionando (comparacion de titulares y espectro).
8. Toda llamada de red tiene un timeout que cabe dentro del limite de la Edge Function.

## Reglas de seguridad (no negociables)

Origen: auditoria de diciembre 2026 con las skills de Red Hat Product Security
([`RedHatProductSecurity/prodsec-skills`](https://github.com/RedHatProductSecurity/prodsec-skills), commit
`d7014af`; varias adaptadas de [Trail of Bits](https://github.com/trailofbits/skills)). Cada regla nace de un
hallazgo real; detalle y motivos en [`docs/seguridad/reglas.md`](docs/seguridad/reglas.md). Una regla solo se
relaja con un PR que explique el riesgo aceptado.

- **S1. Fail-closed por defecto.** Si falta una variable de seguridad (secreto, sal, allowlist), se rechaza
  (401/403/503) y se registra. Prohibido `env.get(X) ?? "valor-inseguro"` y "lista vacia = todos".
- **S2. Control de abuso en todo endpoint publico que escribe o gasta recursos:** autenticacion y/o
  `hit_rate_limit` (global, IP hasheada, usuario; 429 + `Retry-After`; falla cerrado) y validacion de entrada.
- **S3. Nada no confiable se publica sin allowlist.** Solo origenes con `outlets.verificado = true` llegan a
  portada, `/sala` y `/api/noticias`. Lo creado automaticamente nace no verificado.
- **S4. Descargas del servidor solo con `safeFetch`:** https, host publico (sin IPs, `localhost`, sufijos
  internos, puertos raros ni credenciales), redirecciones validadas por salto y timeout.
- **S5. Errores genericos hacia el cliente;** el detalle tecnico va solo a logs.
- **S6. Contenido de terceros nunca es instruccion para el LLM:** `untrusted(tag, texto)` + `UNTRUSTED_RULE`,
  validacion por schema y `enforceQuotes` antes de guardar. La IA no cambia datos curados.
- **S7. Secretos solo en Supabase secrets o Vault** (`LLM_API_KEY`, `service_role`/`sb_secret_*`,
  `INGEST_SECRET`, `RATE_LIMIT_SALT`, `ALLOWED_EMAILS`). Se nombran, nunca se copian. Comparacion con
  `safeEqual`. Si se exponen: rotar y registrar; no reescribir historia.
- **S8. Base de datos con minimo privilegio:** RLS con politicas explicitas en todas las tablas ("sin
  politicas" solo para tablas internas, comentado); funciones con `set search_path` y
  `revoke execute ... from public, anon, authenticated`; `supabase db advisors --remote` antes de mergear
  migraciones.
- **S9. Datos personales minimos:** nada de IPs, emails ni user agents en claro fuera de Auth; hash con sal y
  retencion acotada.
- **S10. PoC sin efectos:** contra produccion, solo lectura o inputs que fallen antes de escribir. Si algo se
  escribe: borrar, verificar con consulta e informar.
- **S11. Vulnerabilidades en privado:** security advisory del repo, no issue publico; el reporte publico se
  publica despues del arreglo desplegado.

### Revision de seguridad antes de cada PR

- [ ] ¿Toca un endpoint publico, una ruta `app/api/*` o una Server Action? → S2, S3, S5.
- [ ] ¿Descarga algo por URL? → S4 (`safeFetch`) y timeout.
- [ ] ¿Lee variables de entorno de seguridad? → S1 con test del caso "falta la variable".
- [ ] ¿Arma prompts o guarda salida del LLM? → S6.
- [ ] ¿Crea tablas, funciones o politicas? → S8 y `supabase db advisors --remote`.
- [ ] ¿Guarda o registra datos de usuarios? → S9 y la regla de privacidad.
- [ ] `git diff` sin secretos, tokens ni URLs con credenciales; logs sin datos personales.
- [ ] Tests nuevos cubren el camino malicioso (input hostil, variable ausente, limite excedido).

## Definicion de terminado

- [ ] Funciona por el camino real del usuario (en produccion tras un deploy aprobado, cuando aplica).
- [ ] Tests cubren el comportamiento nuevo y los bordes; `pnpm lint`, `pnpm test` y `pnpm build` pasan.
- [ ] Errores, timeouts y fallos parciales manejados.
- [ ] Revision de seguridad del diff completa; sin secretos, datos personales ni logs sensibles.
- [ ] Migraciones compatibles hacia adelante y con camino de vuelta documentado en el PR.
- [ ] README y `/metodologia` actualizados si cambia el comportamiento.
- [ ] Hallazgos fuera de alcance reportados como issues (o advisories si son vulnerabilidades), no
      implementados.
- [ ] Lecciones que valga la pena guardar quedan como test, regla o checklist, no solo en el chat.
