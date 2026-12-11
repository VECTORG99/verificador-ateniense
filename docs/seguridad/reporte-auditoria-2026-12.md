# Reporte de auditoria de seguridad — diciembre 2026

Estado: **arreglos desplegados en produccion el 11 dic 2026** (PR #14, merge `494bfaf`). Reglas de
seguridad S1–S11 incorporadas a `AGENTS.md`.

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
| 1 | Publicacion de contenido arbitrario via `analyze-url` | Alta | GHSA-jv7f-jqgv-pjfr | Desplegado (PR #14) |
| 2 | Sin limite de tasa (amplificacion ~35 solicitudes salientes) | Media | GHSA-wphx-g7p2-x2jf | Desplegado (PR #14) |
| 3 | Prompt injection latente (IA apagada en produccion) | Media | GHSA-44xr-2xv8-xhpx | Desplegado (PR #14) |
| 4 | Descarga de hosts internos y errores de red expuestos | Baja | GHSA-85g2-fxp2-gcmm | Desplegado (PR #14) |
| 5 | `ALLOWED_EMAILS` vacio abre la IA (fail-open) | Baja | #8 | Desplegado (PR #14) |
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
- Reglas S1–S11: resumen en `AGENTS.md`, detalle y motivos en [`reglas.md`](reglas.md).

## 6. Verificacion en produccion (11 dic 2026)

Resultados reales tras aplicar migracion → secreto `RATE_LIMIT_SALT` → Edge Functions → web:

- [x] Migracion `20261213000000` aplicada: 35 de 130 medios con `verificado = true`.
- [x] `https://example.com/` → `422` "solo analizamos noticias de medios chilenos verificados"; no se creo
      ningun articulo (`count = 0`).
- [x] `https://127.0.0.1/` → `422` "La URL no es valida." (sin detalle de red).
- [x] Noticia de BioBio (medio verificado) → `200` con su story.
- [x] Rafaga desde una IP: las peticiones 1–20 pasan (422/200), la 21 y siguientes → `429` con
      `Retry-After: 600`.
- [x] Ingesta automatica: 5 noticias nuevas descubiertas y procesadas (`listo`) con el pipeline nuevo.
- [x] `/metodologia` publica la lista de medios verificados.
- [ ] Publicar los 4 advisories (decision del dueno del repo).
- [ ] Prueba end-to-end con IA activa (hoy `AI_ENABLED=false`): `enforceQuotes` y `untrusted` solo tienen
      tests unitarios.
