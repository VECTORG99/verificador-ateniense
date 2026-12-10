import Link from "next/link";
import { AnalyzeForm } from "@/components/analyze-form";
import { createClient } from "@/lib/supabase/server";
import { hasEnvVars } from "@/lib/utils";

export const dynamic = "force-dynamic";

async function LatestStories() {
  if (!hasEnvVars) return null;
  const supabase = await createClient();
  const { data: stories } = await supabase
    .from("stories")
    .select("id, titulo_neutral, created_at, story_articles(count)")
    .order("created_at", { ascending: false })
    .limit(10);
  if (!stories?.length) {
    return <p className="text-sm text-muted-foreground">Aún no hay noticias analizadas. Sé el primero.</p>;
  }
  return (
    <ul className="divide-y">
      {stories.map((s) => (
        <li key={s.id} className="py-3">
          <Link href={`/story/${s.id}`} className="group block">
            <p className="font-serif text-lg leading-snug group-hover:underline">{s.titulo_neutral}</p>
            <p className="text-xs text-muted-foreground">
              {(s.story_articles as unknown as { count: number }[])?.[0]?.count ?? 0} medios ·{" "}
              {new Date(s.created_at).toLocaleString("es-CL", { dateStyle: "medium", timeStyle: "short" })}
            </p>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function Home() {
  return (
    <div className="space-y-12 pt-10">
      <section className="mx-auto max-w-2xl space-y-5 text-center">
        <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Verificador Ateniense</p>
        <h1 className="font-serif text-4xl font-bold leading-tight sm:text-5xl">
          Una noticia, todos los medios, tu criterio.
        </h1>
        <p className="text-muted-foreground">
          Pega el link de una noticia chilena. Buscamos cómo la cubren otros medios, los ubicamos en el
          espectro y la IA te muestra tono, encuadre, títulos y cifras, siempre con la cita que lo respalda.
        </p>
        <AnalyzeForm />
      </section>
      <section className="mx-auto max-w-2xl">
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          Últimas noticias analizadas
        </h2>
        <LatestStories />
      </section>
    </div>
  );
}
