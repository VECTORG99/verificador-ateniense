# Reglas de seguridad del proyecto (propuesta para AGENTS.md)

Estas reglas estan pensadas para entrar en `AGENTS.md`, seccion "Reglas de seguridad (no negociables)". Ese
cambio necesita la aprobacion del dueno del repo. Mientras tanto, este archivo es la referencia.

Origen: auditoria de diciembre 2026 con las skills de Red Hat Product Security
([`RedHatProductSecurity/prodsec-skills`](https://github.com/RedHatProductSecurity/prodsec-skills), commit
`d7014af`; varias adaptadas de [Trail of Bits](https://github.com/trailofbits/skills)). Cada regla nace de un
hallazgo real ([reporte](reporte-auditoria-2026-12.md)). Una regla solo se relaja con un PR que explique el
riesgo aceptado.

**S1. Fail-closed por defecto.** Si falta una variable de seguridad (secreto compartido, sal, allowlist),
el codigo rechaza la peticion (401/403/503) y lo registra; nunca sigue con un valor por defecto ni
interpreta "lista vacia" como "todos". Prohibido `env.get(X) ?? "valor-inseguro"` y
`allowed.length > 0 && ...` como control de acceso. *Por que:* una allowlist vacia abria la IA a cualquier
usuario.

**S2. Todo endpoint publico que escribe o gasta recursos tiene control de abuso.** Edge Functions con
`--no-verify-jwt`, rutas `app/api/*` y Server Actions deben tener, segun corresponda: autenticacion,
limite de tasa (`hit_rate_limit` con buckets global, por IP hasheada y por usuario; 429 + `Retry-After`) y
validacion de entrada. El limite falla cerrado si la base no responde. *Por que:* una peticion anonima
disparaba ~35 solicitudes salientes sin tope.

**S3. Nada no confiable se publica sin una allowlist.** Lo que entra por input de usuario, HTML de terceros
o salida del LLM solo llega a la portada, `/sala` o `/api/noticias` si su origen esta permitido (hoy:
`outlets.verificado = true`). Los registros creados automaticamente (medios, autores) nacen no verificados.
*Por que:* cualquier pagina se publicaba como noticia en el proyector.

**S4. Las descargas del servidor pasan por `safeFetch`.** Nunca `fetch(urlDelUsuario)` directo: solo https,
nombre de host publico (sin IPs literales, `localhost`, sufijos internos, puertos no estandar ni
credenciales), redirecciones manuales validadas en cada salto y timeout. *Por que:* el endpoint intentaba
conectarse a `127.0.0.1` y servia de oraculo de red.

**S5. Errores hacia el cliente son genericos.** El detalle tecnico (errores de red, SQL, stack traces,
respuestas de terceros) va a los logs, nunca al cuerpo de la respuesta.

**S6. Contenido de terceros nunca es instruccion para el LLM.** Todo texto externo (articulos, titulos,
nombres de sitio, salidas previas del modelo) entra al prompt envuelto con `untrusted(tag, texto)` y el
system prompt incluye `UNTRUSTED_RULE`. Lo que el modelo devuelve se valida con schema y con
`enforceQuotes` antes de guardarse. La IA nunca cambia datos curados (medios verificados). *Por que:* una
pagina podia inyectar instrucciones y su resultado se publicaba como analisis propio.

**S7. Secretos solo en Supabase secrets o Vault.** `LLM_API_KEY`, claves `service_role`/`sb_secret_*`,
`INGEST_SECRET`, `RATE_LIMIT_SALT` y `ALLOWED_EMAILS` nunca van al repo, a Vercel, al bundle del cliente,
a logs, a issues ni a PRs (se nombran, no se copian). Los secretos compartidos se comparan en tiempo
constante (`safeEqual`). Si un secreto se expone: rotarlo de inmediato y registrar el incidente; no
reescribir historia.

**S8. Base de datos con minimo privilegio.** RLS activado con politicas explicitas en **todas** las tablas;
"RLS sin politicas" solo para tablas internas de `service_role`, comentado en la migracion. Toda funcion
`security definer` o llamada por RPC desde el backend lleva `set search_path` y
`revoke execute ... from public, anon, authenticated`. Correr `supabase db advisors --remote` antes de
mergear migraciones; cada aviso se corrige o se justifica en el PR.

**S9. Datos personales minimos.** No guardar IPs, emails ni user agents en claro fuera de Auth; si hacen
falta para seguridad, guardar un hash con sal y con retencion acotada (los eventos de limite de tasa se
borran a las 24 h).

**S10. Pruebas de concepto sin efectos.** Una PoC contra produccion debe ser de solo lectura o fallar antes
de escribir (p. ej. una IP interna, no un sitio publico real). Si algo se escribe, se borra de inmediato,
se verifica con una consulta y se informa.

**S11. Vulnerabilidades se reportan en privado.** Hallazgos explotables se registran como *security
advisory* privado del repo, no como issue publico. El reporte publico en `docs/seguridad/` se publica
despues de que el arreglo esta desplegado.

## Revision de seguridad antes de cada PR

- [ ] ¿Toca un endpoint publico, una ruta `app/api/*` o una Server Action? → S2, S3, S5.
- [ ] ¿Descarga algo por URL? → S4 (`safeFetch`) y timeout.
- [ ] ¿Lee variables de entorno de seguridad? → S1 (fail-closed) con test del caso "falta la variable".
- [ ] ¿Arma prompts o guarda salida del LLM? → S6 (`untrusted`, `UNTRUSTED_RULE`, schema, `enforceQuotes`).
- [ ] ¿Crea tablas, funciones o politicas? → S8 y `supabase db advisors --remote`.
- [ ] ¿Guarda o registra datos de usuarios? → S9 y la regla de privacidad.
- [ ] `git diff` sin secretos, tokens ni URLs con credenciales; logs sin datos personales.
- [ ] Tests nuevos cubren el camino malicioso (input hostil, variable ausente, limite excedido), no solo el
      feliz.
