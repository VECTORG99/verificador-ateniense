# Verificador Ateniense

**Una noticia, todos los medios, tu criterio.**

Pegas el link de una noticia chilena; Ateniense encuentra la misma noticia en otros medios, la ubica en un
espectro político (izquierda → derecha) y usa IA para que el lector contraste por sí mismo tono, encuadre,
títulos posiblemente engañosos, cifras y fuentes. Inspirado en Ground News, adaptado a Chile.

Construido en el Supabase Builder Day Santiago (10 dic 2026).

## Cómo se usa

1. Pega la URL de una noticia en la portada y pulsa **Comparar medios**.
2. En ~30-40 s ves la **vista comparativa**: barra de espectro (clickeable, explica cada ubicación),
   punto ciego, resumen neutral (≤120 palabras), coincidencias y diferencias, y una tarjeta por medio con
   tono, encuadre, lenguaje cargado, título vs. cuerpo y cifras con sello de veredicto, siempre con cita.
3. `/medio/[dominio]`: ficha del medio (propiedad, línea editorial, señales del espectro, tu rating).
4. `/autor/[id]`: ficha profesional del periodista (solo firma, medio y artículos; sin etiqueta política).
5. `/cuenta`: guardados, "mi dieta informativa" (opt-in), ratings personales, borrar mis datos.
6. `/sala`: modo proyector con QR y feed en vivo (Realtime) + espectro agregado de la sala.

## Stack

- Next.js 16 (App Router) + TypeScript + Tailwind/shadcn, desplegado en Vercel.
- Supabase: Auth (magic link + anónimo), Postgres con RLS en todas las tablas, Edge Functions (Deno),
  Realtime, pgvector (embeddings `gte-small` integrados en Edge Functions).
- IA: Gemini con Google Search grounding para encontrar cobertura en otros medios y salida JSON
  estructurada validada contra schema (1 reintento, luego error amigable). La API key vive solo en
  Supabase secrets (`LLM_API_KEY`).

## Arquitectura

```
Navegador ──► Edge Function analyze-url ──► fetch + extracción (JSON-LD/meta/<p>)
                    │                     ──► Gemini + Google Search: misma noticia en otros medios
                    │                     ──► Gemini JSON: análisis por artículo (en paralelo, timeout)
                    │                     ──► Gemini JSON: resumen neutral / coincidencias / diferencias
                    └─► upsert (service_role) outlets/authors/articles/analyses/stories ──► Realtime /sala
```

Caché por URL normalizada: una misma noticia se analiza una sola vez para todos.

## Metodología (resumen)

- Clasificamos **medios y artículos, nunca personas** (Ley 21.719: opiniones políticas = dato sensible).
- Escala −2 (izquierda) a +2 (derecha). Señales mostradas por separado: propiedad (dato público), línea
  editorial declarada, análisis de IA agregado, y rating personal del usuario (solo para él).
- Ubicación inicial = estimación del equipo, abierta a revisión; lo desconocido se muestra como "sin dato".
- No republicamos: solo título, extracto ≤300 caracteres, análisis propio y link al original.
- Toda conclusión de la IA trae cita textual y lenguaje prudente. La IA sugiere, el lector decide.

Detalle en `/metodologia`.

## Ingesta automática y API

- **Ingesta:** cada 15 minutos `pg_cron` llama a la Edge Function `ingest-news?paso=descubrir`, que lee
  los feeds RSS/Atom/sitemap de los medios con `outlets.rss_url` y encola las noticias de las últimas
  12 h (máx. 3 por medio, sin deportes ni espectáculos). Cada 2 minutos `?paso=procesar` toma 2 URLs de
  la cola (`ingest_queue`) y las analiza con `analyze-url`, que las agrupa con la misma noticia de otros
  medios. La ingesta no usa IA salvo que `INGEST_USE_AI=true`.
- **API pública (solo lectura):** `GET /api/noticias?limit=20` devuelve las últimas stories con sus
  artículos, medio, tramo del espectro y conteo por tramo. Cache de 60 s, CORS abierto.

Configuración (una vez, fuera del repo):

```bash
supabase secrets set INGEST_SECRET=<aleatorio>
# en Vault (SQL): vault.create_secret('<https://ref.supabase.co>', 'project_url')
#                 vault.create_secret('<mismo INGEST_SECRET>', 'ingest_secret')
supabase functions deploy ingest-news --no-verify-jwt
```

## Desarrollo local

Antes de contribuir (personas o agentes), lee [`AGENTS.md`](AGENTS.md): el repo sigue
[A-Dev](https://github.com/scanalesespinoza/adev) y todo cambio entra por pull request con CI en verde
(`pnpm lint`, `pnpm test`, `pnpm build`).

```bash
pnpm install
cp .env.example .env.local   # NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
pnpm dev
pnpm test
```

Supabase:

```bash
supabase link --project-ref <ref>
supabase db push                       # migraciones en supabase/migrations
supabase secrets set LLM_API_KEY=...   # nunca en el repo ni en Vercel
supabase functions deploy analyze-url --no-verify-jwt
```
