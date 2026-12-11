# Reporte de auditoria de seguridad — diciembre 2026

Estado: **arreglos listos en PR #14, pendientes de merge y despliegue.** Este reporte se publica en `main`
recien cuando el arreglo esta en produccion (regla S11).

## 1. Alcance

- Repositorio `VECTORG99/verificador-ateniense`, `main` en `fafe94b` (11 dic 2026).
- Produccion: proyecto Supabase `ikiznemfcwpayadtqlyx` y https://verificador-ateniense.vercel.app.
- Superficie revisada: Edge Functions `analyze-url` (publica, `--no-verify-jwt`) e `ingest-news`, ruta
  `GET /api/noticias`, Server Actions de `/cuenta`, migraciones (RLS, funciones, pg_cron/pg_net) y prompts
  del LLM.
- Fuera de alcance: dependencias de terceros (sin SCA), configuracion de Vercel y pruebas de carga.

## 2. Metodologia y origen de las skills

Skills de [Red Hat Product Security](https://github.com/RedHatProductSecurity/prodsec-skills) (org oficial
de Red Hat en GitHub, Apache-2.0), fijadas al commit `d7014af` (30 nov 2026), copiadas sin modificar:

| Skill | Uso | Licencia / origen |
| --- | --- | --- |
| `audit-context-building` | Mapa de entradas publicas, limites de confianza y flujos de datos | CC BY-SA 4.0, adaptada de [Trail of Bits](https://github.com/trailofbits/skills) |
| `insecure-defaults` | Defaults fail-open en variables de entorno y allowlists | CC BY-SA 4.0, Trail of Bits |
| `rate-limiting` | Control de abuso en endpoints publicos | Apache-2.0, Red Hat |
| `prompt-injection-mitigation` | Contenido de terceros en prompts | Apache-2.0, Red Hat |
| `database-security`, `authorization` | RLS, funciones y privilegios | Apache-2.0, Red Hat |
| `fp-check` | Verificacion de cada hallazgo (6 compuertas) antes de reportar | CC BY-SA 4.0, Trail of Bits |

Complemento: `supabase db advisors --remote` (linter oficial de Supabase).

## 3. Resumen

| # | Hallazgo | Severidad | Registro | Estado |
| --- | --- | --- | --- | --- |
| 1 | Publicacion de contenido arbitrario via `analyze-url` | Alta | GHSA-jv7f-jqgv-pjfr | Arreglado en PR #14 |
| 2 | Sin limite de tasa (amplificacion ~35 solicitudes salientes) | Media | GHSA-wphx-g7p2-x2jf | Arreglado en PR #14 |
| 3 | Prompt injection latente (IA apagada en produccion) | Media | GHSA-44xr-2xv8-xhpx | Arreglado en PR #14 |
| 4 | Descarga de hosts internos y errores de red expuestos | Baja | GHSA-85g2-fxp2-gcmm | Arreglado en PR #14 |
| 5 | `ALLOWED_EMAILS` vacio abre la IA (fail-open) | Baja | #8 | Arreglado en PR #14 |
| 6 | Proveedor de contrasena / leaked password protection | Baja (no verificado) | #9 | Pendiente (config. de Auth) |

Falsos positivos descartados con `fp-check`:
- Enlaces `javascript:` en `fuente_oficial_url`: ya filtrados por regex `^https?://` en `article-card.tsx`
  y bloqueados por React 19 (compuerta 6, proteccion del entorno).
- Aviso `auth_allow_anonymous_sign_ins` en tablas de usuario: es una funcion del producto ("probar sin
  cuenta"); las politicas aislan por `auth.uid()` (compuerta 3, sin impacto real).

## 4. Hallazgos

### 4.1 Publicacion de contenido arbitrario (Alta)
- **Evidencia:** el control de acceso de `analyze-url` solo aplicaba con IA activa; la unica validacion de
  la URL era `^https://`; se creaba un medio para cualquier dominio; portada y `/sala` listan todas las
  stories.
- **PoC real:** `POST {"url":"https://example.com/"}` → 200 con story nueva. Los datos se borraron de
  inmediato y se verifico con una consulta (story, articulo y medio en 0).
- **Impacto:** cualquiera sin cuenta podia poner un titular inventado en el proyector y la portada.
- **Arreglo:** `outlets.verificado` (35 medios curados); el origen debe ser verificado, antes de descargar y
  tras redirecciones. Regresion: test que confirma 0 descargas para `example.com`.

### 4.2 Sin limite de tasa (Media)
- **Evidencia:** por URL no cacheada: 1 descarga + 2 busquedas + hasta 24 resoluciones + ~7 descargas +
  embeddings. Variar un parametro (`?x=1`) evitaba el cache.
- **Arreglo:** `hit_rate_limit()` en Postgres con advisory lock: 300/h global, 20/10 min por IP (SHA-256 con
  sal, sin IP en claro), 30/h por usuario; 429 + `Retry-After`; falla cerrado. Cache por URL canonica.

### 4.3 Prompt injection latente (Media)
- **Evidencia:** el texto del articulo entraba sin delimitar al prompt y la salida se publicaba;
  `classifyOutlet` usaba el nombre del sitio y un titular sin delimitar.
- **Arreglo:** `untrusted()` + `UNTRUSTED_RULE` en el system prompt; `enforceQuotes` descarta hallazgos cuya
  cita no existe en el articulo; la IA no reclasifica medios verificados.

### 4.4 Hosts internos y errores expuestos (Baja)
- **PoC real:** `https://127.0.0.1/` → 422 con `tcp connect error: Connection refused (os error 111)`. No se
  demostro acceso a servicios internos.
- **Arreglo:** `safeFetch` (solo https, host publico, redirecciones validadas por salto, max 5) y mensajes
  genericos al cliente.

### 4.5 Allowlist fail-open (Baja)
- **Evidencia:** `allowed.length > 0 && !allowed.includes(email)`; produccion tenia la variable, por eso baja.
- **Arreglo:** `aiAccess()` responde `misconfigured` → 503.

## 5. Riesgo residual y pendientes

- Una sala detras de una sola IP publica comparte 20 analisis cada 10 minutos.
- Ya no se pueden pegar noticias de medios no verificados (decision de producto, explicada en
  `/metodologia`). Curaduria de medios nuevos: #11.
- Auth (#9) y despliegue continuo (#13) siguen abiertos.
- Las reglas S1–S11 propuestas para `AGENTS.md` estan en [`reglas.md`](reglas.md), pendientes de aprobacion.

## 6. Verificacion tras el despliegue

- [ ] Migracion `20261213000000` aplicada; 35 medios con `verificado = true`.
- [ ] Secreto `RATE_LIMIT_SALT` configurado antes del deploy de funciones.
- [ ] Dominio no verificado → 422; IP interna → 422 sin detalle de red; noticia de medio verificado → 200.
- [ ] Rafaga de 21 peticiones desde una IP → 429 con `Retry-After`.
- [ ] Ingesta automatica sigue procesando (`ingest_queue` pasa a `listo`).
- [ ] Advisories publicados con el commit del arreglo.
