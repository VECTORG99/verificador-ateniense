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
- **Overlay del proyecto:** las reglas de producto de abajo.

## Flujo de entrega

1. Aclara resultado, criterios de aceptacion, alcance y autoridad. Si hay issue, es la fuente de verdad;
   el trabajo nuevo descubierto se convierte en un issue nuevo, no en una rama mas ancha.
2. Inspecciona antes de cambiar: `git status`, rama actual, `git fetch`. Preserva cambios locales ajenos.
3. Una rama nueva por objetivo desde `main` actualizado: `feat/`, `fix/`, `chore/`, `docs/`, `test/`.
4. Commits atomicos con Conventional Commits en espanol (`feat:`, `fix:`, `chore:`, `docs:`, `test:`).
5. **Nada llega a `main` sin pull request con el check `CI / check` en verde.** `main` esta protegida: sin
   push directo ni force-push.
6. Antes de abrir el PR: `pnpm lint`, `pnpm test` y `pnpm build` en verde, y revision del diff por secretos
   y patrones de seguridad (input del usuario en logs, URLs, redirects, auth, persistencia). Completa la
   plantilla de PR.
7. Tras el merge: despliega solo con aprobacion, verifica en produccion por el camino real del usuario
   (pegar un link en https://verificador-ateniense.vercel.app y abrir la story) y borra la rama.
8. Si algo se rompe en produccion: detener trabajo nuevo, volver a un estado conocido y abrir un PR
   correctivo con causa raiz y prevencion.

## Comandos

| Que | Comando |
| --- | --- |
| Instalar | `pnpm install` |
| Desarrollo | `pnpm dev` |
| Lint | `pnpm lint` |
| Tests (pipeline de la Edge Function, Node `--test`) | `pnpm test` |
| Build | `pnpm build` |
| Migraciones (R3) | `supabase db push --remote` |
| Edge Function (R3) | `supabase functions deploy analyze-url --no-verify-jwt` |
| Deploy web (R3) | `vercel deploy --prod` |

## Mapa del repo

- `app/`: rutas Next.js (`/`, `/story/[id]`, `/medio/[dominio]`, `/autor/[id]`, `/cuenta`, `/sala`,
  `/metodologia`, `/auth/*`).
- `components/`: UI (barra de espectro, tarjetas por articulo, formularios).
- `lib/`: clientes Supabase (`@supabase/ssr`) y tipos/tramos del espectro.
- `supabase/migrations/`: **unica** fuente del esquema. Nunca cambies el esquema desde el dashboard.
- `supabase/functions/analyze-url/`: extraccion, busqueda de cobertura, IA opcional y agrupacion de
  stories. `extract.ts`, `llm.ts`, `schemas.ts` y `pipeline.ts` no usan APIs de Deno para poder testearlos
  con Node; mantenlo asi.

## Reglas del producto (no negociables)

1. **Clasificar medios y articulos, nunca personas.** Ley 21.719: las opiniones politicas son dato
   sensible. La ficha de periodista solo muestra firma, medio y articulos (titulo, fecha, link).
2. **No republicar:** solo titulo, extracto de maximo 300 caracteres, analisis propio y link al original.
3. **Toda conclusion de la IA** lleva cita textual y lenguaje prudente ("posible titulo enganoso"). La IA
   sugiere, el lector decide. Cada salida del LLM se valida contra su JSON schema: un reintento y luego
   un error amigable.
4. **Espectro transparente:** cada ubicacion muestra sus senales con fuente; lo desconocido es "sin dato",
   nunca inventado. El usuario puede discrepar con su rating personal.
5. **Privacidad:** el historial de lectura es opt-in, privado por RLS y borrable. RLS activado con
   politicas explicitas en **todas** las tablas.
6. **Secretos:** `LLM_API_KEY`, las claves `service_role`/`sb_secret_*` y la lista de usuarios autorizados
   viven solo en Supabase secrets. Nunca en el repo, en Vercel, en el bundle del cliente, en logs ni en PRs.
   Si un secreto se expone: rotarlo de inmediato y registrar el incidente; no reescribir historia.
7. **Una noticia, una story:** cache por URL normalizada y agrupacion por articulos compartidos o
   similitud de embedding (`match_story`).
8. **Costo de IA acotado:** la IA solo corre para usuarios en `ALLOWED_EMAILS` y si `AI_ENABLED` no es
   `false`. Sin IA el producto sigue funcionando (comparacion de titulares y espectro).
9. Toda llamada de red tiene un timeout que cabe dentro del limite de la Edge Function.

## Definicion de terminado

- [ ] Funciona por el camino real del usuario (en produccion tras un deploy aprobado, cuando aplica).
- [ ] Tests cubren el comportamiento nuevo y los bordes; `pnpm lint`, `pnpm test` y `pnpm build` pasan.
- [ ] Errores, timeouts y fallos parciales manejados.
- [ ] Sin secretos, datos personales ni logs sensibles.
- [ ] Migraciones compatibles hacia adelante y con camino de vuelta documentado en el PR.
- [ ] README y `/metodologia` actualizados si cambia el comportamiento.
- [ ] Hallazgos fuera de alcance reportados como issues, no implementados.
- [ ] Lecciones que valga la pena guardar quedan como test, regla o checklist, no solo en el chat.
