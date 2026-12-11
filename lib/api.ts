// Forma publica (estable) de una story para la API /api/noticias. Sin dependencias de Next para testearla.
import { bucketOf, type Bucket } from "./types.ts";

export type ApiStory = {
  id: string;
  titulo: string;
  resumen: string | null;
  creada_en: string;
  url: string;
  punto_ciego: string | null;
  espectro: Record<Bucket, number>;
  articulos: { titulo: string; url: string; medio: string | null; dominio: string | null; tramo: Bucket; publicado_en: string | null }[];
};

export type StoryRow = {
  id: string;
  titulo_neutral: string;
  resumen_neutral: string | null;
  punto_ciego: string | null;
  created_at: string;
  story_articles: {
    es_origen: boolean;
    article: {
      titulo: string;
      url: string;
      publicado_en: string | null;
      outlet: { nombre: string; dominio: string; espectro: number | null } | null;
    } | null;
  }[];
};

export function toApiStory(row: StoryRow, siteUrl: string): ApiStory {
  const espectro: Record<Bucket, number> = {
    izquierda: 0, centro_izquierda: 0, centro: 0, centro_derecha: 0, derecha: 0, sin_clasificar: 0,
  };
  const articulos = [...row.story_articles]
    .sort((a, b) => Number(b.es_origen) - Number(a.es_origen))
    .flatMap((sa) => (sa.article ? [sa.article] : []))
    .map((a) => {
      const tramo = bucketOf(a.outlet?.espectro);
      espectro[tramo]++;
      return {
        titulo: a.titulo,
        url: a.url,
        medio: a.outlet?.nombre ?? null,
        dominio: a.outlet?.dominio ?? null,
        tramo,
        publicado_en: a.publicado_en,
      };
    });
  return {
    id: row.id,
    titulo: row.titulo_neutral,
    resumen: row.resumen_neutral,
    creada_en: row.created_at,
    url: `${siteUrl.replace(/\/$/, "")}/story/${row.id}`,
    punto_ciego: row.punto_ciego,
    espectro,
    articulos,
  };
}

/** Limite seguro para ?limit= (1..50, por defecto 20). */
export function parseLimit(raw: string | null): number {
  const n = Number.parseInt(raw ?? "", 10);
  if (!Number.isFinite(n) || n < 1) return 20;
  return Math.min(n, 50);
}
