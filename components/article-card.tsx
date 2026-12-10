import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { bucketInfo, bucketOf, firstAnalysis, TONOS, VEREDICTOS, type Article } from "@/lib/types";

function Quote({ children }: { children: React.ReactNode }) {
  return (
    <blockquote className="border-l-2 border-muted-foreground/40 pl-2 font-serif text-[13px] italic leading-snug">
      “{children}”
    </blockquote>
  );
}

export function VerdictStamp({ veredicto }: { veredicto: string }) {
  const v = VEREDICTOS[veredicto] ?? VEREDICTOS.no_verificable;
  return (
    <span
      className={`inline-block -rotate-2 rounded-sm border-2 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${v.cls}`}
    >
      {v.label}
    </span>
  );
}

export function ArticleCard({ article, isOrigin }: { article: Article; isOrigin?: boolean }) {
  const an = firstAnalysis(article.analyses);
  const outlet = article.outlet;
  const b = bucketInfo(bucketOf(outlet?.espectro));
  const titulo = an?.titulo_evidencia;

  return (
    <article className="flex w-[85vw] max-w-sm shrink-0 snap-start flex-col gap-3 rounded-lg border bg-card p-4 sm:w-auto sm:max-w-none">
      <header className="space-y-1">
        <div className="flex items-center justify-between gap-2">
          {outlet ? (
            <Link href={`/medio/${outlet.dominio}`} className="text-sm font-semibold hover:underline">
              {outlet.nombre}
            </Link>
          ) : (
            <span className="text-sm font-semibold">Medio sin dato</span>
          )}
          <span
            className="rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase"
            style={{ background: b.color, color: b.text }}
          >
            {b.label}
          </span>
        </div>
        {isOrigin && <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Noticia que pegaste</p>}
        <a href={article.url} target="_blank" rel="noreferrer" className="group block">
          <h3 className="font-serif text-lg font-semibold leading-snug group-hover:underline">
            {article.titulo} <ExternalLink className="inline h-3 w-3" />
          </h3>
        </a>
        <p className="text-xs text-muted-foreground">
          {article.author ? (
            <Link href={`/autor/${article.author.id}`} className="hover:underline">
              {article.author.nombre}
            </Link>
          ) : (
            "Firma: sin dato"
          )}
          {article.publicado_en &&
            ` · ${new Date(article.publicado_en).toLocaleDateString("es-CL", { dateStyle: "medium" })}`}
        </p>
        {article.extracto && <p className="text-sm text-muted-foreground">{article.extracto}</p>}
      </header>

      {!an ? (
        <p className="text-sm text-muted-foreground">Sin análisis de IA para este artículo (no se pudo leer el texto).</p>
      ) : (
        <div className="space-y-3 text-sm">
          <dl className="grid grid-cols-2 gap-2">
            <div>
              <dt className="text-[10px] uppercase tracking-wider text-muted-foreground">Tono</dt>
              <dd className="font-medium">
                {TONOS[an.tono ?? ""] ?? "sin dato"}
                {an.tono_hacia && <span className="font-normal text-muted-foreground"> hacia {an.tono_hacia}</span>}
              </dd>
            </div>
            <div>
              <dt className="text-[10px] uppercase tracking-wider text-muted-foreground">Encuadre</dt>
              <dd className="font-medium capitalize">{an.encuadre ?? "sin dato"}</dd>
            </div>
          </dl>

          {titulo && (
            <div
              className={`space-y-1 rounded-md border p-2 ${titulo.posible_enganoso ? "border-orange-600/60 bg-orange-50 dark:bg-orange-950/30" : ""}`}
            >
              <p className="text-[10px] font-semibold uppercase tracking-wider">
                {titulo.posible_enganoso ? "⚠ Posible título engañoso" : "Título vs. cuerpo: consistente"}
              </p>
              <p>{titulo.explicacion}</p>
              {titulo.posible_enganoso && titulo.cita_titulo && <Quote>{titulo.cita_titulo}</Quote>}
              {titulo.posible_enganoso && titulo.cita_cuerpo && <Quote>{titulo.cita_cuerpo}</Quote>}
            </div>
          )}

          {an.lenguaje_cargado?.length > 0 && (
            <div className="space-y-1">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Lenguaje con carga valorativa
              </p>
              <ul className="space-y-1.5">
                {an.lenguaje_cargado.slice(0, 4).map((l, i) => (
                  <li key={i}>
                    <Quote>{l.frase}</Quote>
                    <p className="text-xs text-muted-foreground">{l.por_que}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {an.cifras?.length > 0 && (
            <div className="space-y-1">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Cifras</p>
              <ul className="space-y-2">
                {an.cifras.map((c, i) => (
                  <li key={i} className="space-y-1 rounded-md bg-muted/50 p-2">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-medium">{c.afirmacion}</p>
                      <VerdictStamp veredicto={c.veredicto} />
                    </div>
                    <Quote>{c.cita}</Quote>
                    {c.explicacion && <p className="text-xs">{c.explicacion}</p>}
                    {c.fuente_oficial_url && /^https?:\/\//.test(c.fuente_oficial_url) && (
                      <a
                        href={c.fuente_oficial_url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs underline"
                      >
                        Fuente oficial sugerida
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {an.omisiones?.length > 0 && (
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Datos que incluye este medio
              </p>
              <ul className="ml-4 list-disc text-xs">
                {an.omisiones.slice(0, 5).map((d, i) => (
                  <li key={i}>{d}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </article>
  );
}
