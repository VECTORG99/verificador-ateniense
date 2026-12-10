import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

// Ficha PROFESIONAL: firma, medio y articulos publicados. Sin ninguna clasificacion de la persona.
export default async function AutorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const { data: author } = await supabase
    .from("authors")
    .select("id, nombre, outlet:outlets(nombre, dominio)")
    .eq("id", id)
    .maybeSingle();
  if (!author) notFound();
  const outlet = author.outlet as unknown as { nombre: string; dominio: string } | null;

  const { data: articles } = await supabase
    .from("articles")
    .select("id, url, titulo, publicado_en")
    .eq("author_id", id)
    .order("publicado_en", { ascending: false, nullsFirst: false })
    .limit(30);

  return (
    <div className="mx-auto max-w-2xl space-y-6 pt-8">
      <header className="space-y-1">
        <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Ficha profesional</p>
        <h1 className="font-serif text-3xl font-bold">{author.nombre}</h1>
        {outlet && (
          <p className="text-sm">
            Firma en <Link href={`/medio/${outlet.dominio}`} className="underline">{outlet.nombre}</Link>
          </p>
        )}
      </header>
      <section>
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          Artículos publicados encontrados
        </h2>
        <ul className="divide-y">
          {(articles ?? []).map((a) => (
            <li key={a.id} className="py-2">
              <a href={a.url} target="_blank" rel="noreferrer" className="font-serif hover:underline">
                {a.titulo}
              </a>
              <p className="text-xs text-muted-foreground">
                {a.publicado_en
                  ? new Date(a.publicado_en).toLocaleDateString("es-CL", { dateStyle: "long" })
                  : "fecha sin dato"}
              </p>
            </li>
          ))}
        </ul>
      </section>
      <p className="text-xs text-muted-foreground">
        Esta ficha contiene solo información profesional pública. Ateniense no clasifica políticamente a
        periodistas ni a personas (Ley 21.719).
      </p>
    </div>
  );
}
