import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { SpectrumBar } from "@/components/spectrum-bar";
import { ArticleCard } from "@/components/article-card";
import { SaveButton } from "@/components/save-button";
import { ReadTracker } from "@/components/read-tracker";
import { firstAnalysis, type Article, type Story } from "@/lib/types";

export const dynamic = "force-dynamic";

const SELECT = `id, titulo_neutral, resumen_neutral, coincidencias, diferencias, punto_ciego, source_url, created_at,
  story_articles ( es_origen, article:articles ( id, url, titulo, extracto, publicado_en,
    outlet:outlets ( * ), author:authors ( id, nombre ), analyses ( * ) ) )`;

export default async function StoryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const { data } = await supabase.from("stories").select(SELECT).eq("id", id).maybeSingle();
  if (!data) notFound();

  const story = data as unknown as Story & {
    story_articles: { es_origen: boolean; article: Article }[];
  };
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub as string | undefined;

  let ratings: Record<string, number> = {};
  let saved = false;
  if (userId) {
    const [{ data: r }, { data: s }] = await Promise.all([
      supabase.from("user_outlet_ratings").select("outlet_id, espectro_personal"),
      supabase.from("user_saves").select("story_id").eq("story_id", id).maybeSingle(),
    ]);
    ratings = Object.fromEntries((r ?? []).map((x) => [x.outlet_id, Number(x.espectro_personal)]));
    saved = !!s;
  }

  const sas = [...story.story_articles].sort((a, b) => Number(b.es_origen) - Number(a.es_origen));
  const articles = sas.map((s) => s.article).filter(Boolean);
  const outlets = articles.map((a) => a.outlet).filter((o): o is NonNullable<typeof o> => !!o);
  const enganosos = articles.filter((a) => firstAnalysis(a.analyses)?.titulo_enganoso).length;

  return (
    <div className="space-y-8 pt-8">
      <ReadTracker articleId={sas.find((s) => s.es_origen)?.article?.id ?? articles[0]?.id} />
      <header className="space-y-3">
        <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Título neutral (IA)</p>
        <h1 className="font-serif text-3xl font-bold leading-tight sm:text-4xl">{story.titulo_neutral}</h1>
        <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
          <span>{articles.length} medios</span>
          {enganosos > 0 && <span>· {enganosos} con posible título engañoso</span>}
          <span>· {new Date(story.created_at).toLocaleString("es-CL", { dateStyle: "medium", timeStyle: "short" })}</span>
          <SaveButton storyId={story.id} initialSaved={saved} loggedIn={!!userId} />
        </div>
      </header>

      <SpectrumBar items={outlets.map((o) => ({ outlet: o, personal: ratings[o.id] ?? null }))} />

      <section className="grid gap-6 md:grid-cols-3">
        <div className="space-y-2 md:col-span-2">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">Resumen neutral</h2>
          <p className="font-serif text-lg leading-relaxed">{story.resumen_neutral}</p>
        </div>
        <div className="space-y-2">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">En qué coinciden</h2>
          <ul className="ml-4 list-disc space-y-1 text-sm">
            {(story.coincidencias ?? []).map((c, i) => (
              <li key={i}>{c}</li>
            ))}
          </ul>
        </div>
      </section>

      {story.diferencias?.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">En qué difieren</h2>
          <ul className="grid gap-2 sm:grid-cols-2">
            {story.diferencias.map((d, i) => (
              <li key={i} className="rounded-md border p-3 text-sm">
                {d.medio && <p className="font-semibold">{d.medio}</p>}
                <p>{d.diferencia}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="space-y-2">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          Cómo lo cubre cada medio
        </h2>
        <div className="-mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-4 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 lg:grid-cols-3">
          {sas.map((s) => s.article && <ArticleCard key={s.article.id} article={s.article} isOrigin={s.es_origen} />)}
        </div>
      </section>

      <p className="text-xs text-muted-foreground">
        Análisis generado por IA a partir del texto público de cada artículo. Las conclusiones son sugerencias
        con la cita que las respalda: revisa el original y saca tus propias conclusiones.
      </p>
    </div>
  );
}
