import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { bucketInfo, bucketOf, type Outlet } from "@/lib/types";
import { OutletRating } from "@/components/outlet-rating";

export const dynamic = "force-dynamic";

const SD = <span className="text-muted-foreground">sin dato</span>;

export default async function MedioPage({ params }: { params: Promise<{ dominio: string }> }) {
  const { dominio } = await params;
  const supabase = await createClient();
  const { data: outlet } = await supabase
    .from("outlets")
    .select("*")
    .eq("dominio", decodeURIComponent(dominio))
    .maybeSingle<Outlet>();
  if (!outlet) notFound();

  const [{ data: articles }, { data: claims }] = await Promise.all([
    supabase
      .from("articles")
      .select("id, url, titulo, publicado_en, analyses(tono, encuadre), story_articles(story_id)")
      .eq("outlet_id", outlet.id)
      .order("created_at", { ascending: false })
      .limit(20),
    supabase.auth.getClaims(),
  ]);
  const userId = claims?.claims?.sub;
  let personal: number | null = null;
  if (userId) {
    const { data } = await supabase
      .from("user_outlet_ratings")
      .select("espectro_personal")
      .eq("outlet_id", outlet.id)
      .maybeSingle();
    personal = data ? Number(data.espectro_personal) : null;
  }

  // Senal agregada de IA: distribucion de tono en sus articulos analizados
  const tonos: Record<string, number> = {};
  for (const a of articles ?? []) {
    const an = Array.isArray(a.analyses) ? a.analyses[0] : a.analyses;
    if (an?.tono) tonos[an.tono] = (tonos[an.tono] ?? 0) + 1;
  }
  const b = bucketInfo(bucketOf(outlet.espectro));

  return (
    <div className="mx-auto max-w-3xl space-y-8 pt-8">
      <header className="space-y-2">
        <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Ficha del medio</p>
        <h1 className="font-serif text-4xl font-bold">{outlet.nombre}</h1>
        <p className="text-sm text-muted-foreground">{outlet.dominio}</p>
      </header>

      <dl className="grid gap-4 sm:grid-cols-2">
        <div>
          <dt className="text-xs uppercase tracking-wider text-muted-foreground">Propietario / grupo</dt>
          <dd>{outlet.propietario ?? SD}</dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-wider text-muted-foreground">Tipo de propiedad</dt>
          <dd className="capitalize">{outlet.tipo_propiedad ?? SD}</dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-wider text-muted-foreground">Línea editorial declarada</dt>
          <dd>{outlet.linea_editorial_declarada ?? SD}</dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-wider text-muted-foreground">Ubicación estimada</dt>
          <dd>
            <span className="rounded px-2 py-0.5 text-sm font-semibold" style={{ background: b.color, color: b.text }}>
              {b.label}
            </span>{" "}
            {outlet.espectro !== null && (
              <span className="text-xs text-muted-foreground">({Number(outlet.espectro) > 0 ? "+" : ""}{outlet.espectro} en escala −2 a +2)</span>
            )}
          </dd>
        </div>
      </dl>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">Señales usadas</h2>
        <ul className="space-y-2 text-sm">
          {(outlet.espectro_senales ?? []).map((s, i) => (
            <li key={i} className="rounded-md border p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{s.tipo}</p>
              <p>{s.detalle}</p>
              {s.fuente && <p className="text-xs text-muted-foreground">Fuente: {s.fuente}</p>}
            </li>
          ))}
          <li className="rounded-md border p-3">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Análisis IA agregado (artículos analizados aquí)
            </p>
            {Object.keys(tonos).length === 0 ? (
              <p className="text-muted-foreground">sin dato todavía</p>
            ) : (
              <p>
                {Object.entries(tonos)
                  .map(([t, n]) => `${t}: ${n}`)
                  .join(" · ")}
              </p>
            )}
          </li>
        </ul>
      </section>

      <OutletRating outletId={outlet.id} initial={personal} loggedIn={!!userId} />

      <section className="space-y-2">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">Artículos analizados</h2>
        <ul className="divide-y text-sm">
          {(articles ?? []).map((a) => {
            const sid = (a.story_articles as { story_id: string }[])?.[0]?.story_id;
            return (
              <li key={a.id} className="py-2">
                {sid ? (
                  <Link href={`/story/${sid}`} className="font-serif hover:underline">{a.titulo}</Link>
                ) : (
                  <a href={a.url} className="font-serif hover:underline">{a.titulo}</a>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
