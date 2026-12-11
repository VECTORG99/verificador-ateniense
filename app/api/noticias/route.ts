import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { parseLimit, toApiStory, type StoryRow } from "@/lib/api";

// API publica de solo lectura: ultimas noticias agrupadas con sus medios y tramo del espectro.
// GET /api/noticias?limit=20
export const revalidate = 60;

export async function GET(request: NextRequest) {
  const limit = parseLimit(request.nextUrl.searchParams.get("limit"));
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { auth: { persistSession: false } },
  );
  const { data, error } = await supabase
    .from("stories")
    .select(
      "id, titulo_neutral, resumen_neutral, punto_ciego, created_at, story_articles(es_origen, article:articles(titulo, url, publicado_en, outlet:outlets(nombre, dominio, espectro)))",
    )
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) {
    return NextResponse.json({ error: "No se pudieron obtener las noticias" }, { status: 502 });
  }
  const site = request.nextUrl.origin;
  return NextResponse.json(
    { noticias: (data as unknown as StoryRow[]).map((r) => toApiStory(r, site)) },
    { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300", "Access-Control-Allow-Origin": "*" } },
  );
}
