export type Bucket =
  | "izquierda"
  | "centro_izquierda"
  | "centro"
  | "centro_derecha"
  | "derecha"
  | "sin_clasificar";

export const BUCKETS: { id: Bucket; label: string; short: string; color: string; text: string }[] = [
  { id: "izquierda", label: "Izquierda", short: "Izq", color: "#2f6b6f", text: "#ffffff" },
  { id: "centro_izquierda", label: "Centro-izquierda", short: "C-Izq", color: "#6fa3a3", text: "#0b1f20" },
  { id: "centro", label: "Centro / neutral", short: "Centro", color: "#c9c2b4", text: "#1f1b14" },
  { id: "centro_derecha", label: "Centro-derecha", short: "C-Der", color: "#dfa86c", text: "#2a1a08" },
  { id: "derecha", label: "Derecha", short: "Der", color: "#a85f33", text: "#ffffff" },
  { id: "sin_clasificar", label: "Sin clasificar", short: "S/C", color: "#9ca3af", text: "#111827" },
];

export function bucketOf(espectro: number | null | undefined): Bucket {
  if (espectro === null || espectro === undefined) return "sin_clasificar";
  const e = Number(espectro);
  if (e <= -1.5) return "izquierda";
  if (e <= -0.5) return "centro_izquierda";
  if (e < 0.5) return "centro";
  if (e < 1.5) return "centro_derecha";
  return "derecha";
}

export function bucketInfo(b: Bucket) {
  return BUCKETS.find((x) => x.id === b)!;
}

export type Outlet = {
  id: string;
  nombre: string;
  dominio: string;
  propietario: string | null;
  tipo_propiedad: string | null;
  linea_editorial_declarada: string | null;
  espectro: number | null;
  espectro_senales: { tipo: string; detalle: string; fuente?: string }[];
  logo_url: string | null;
};

export type Analysis = {
  tono: "neutral" | "favorable" | "critico" | "mixto" | null;
  tono_hacia: string | null;
  encuadre: string | null;
  lenguaje_cargado: { frase: string; por_que: string }[];
  titulo_enganoso: boolean;
  titulo_evidencia: {
    posible_enganoso: boolean;
    explicacion: string;
    cita_titulo?: string;
    cita_cuerpo?: string;
  } | null;
  cifras: {
    afirmacion: string;
    cita: string;
    veredicto: string;
    explicacion?: string;
    fuente_oficial_url?: string;
  }[];
  omisiones: string[];
  modelo: string | null;
};

export type Article = {
  id: string;
  url: string;
  titulo: string;
  extracto: string | null;
  publicado_en: string | null;
  outlet: Outlet | null;
  author: { id: string; nombre: string } | null;
  analyses: Analysis | Analysis[] | null;
};

export type Story = {
  id: string;
  titulo_neutral: string;
  resumen_neutral: string | null;
  coincidencias: string[];
  diferencias: { medio?: string; diferencia?: string }[];
  punto_ciego: string | null;
  source_url: string | null;
  created_at: string;
};

export function firstAnalysis(a: Article["analyses"]): Analysis | null {
  if (!a) return null;
  return Array.isArray(a) ? (a[0] ?? null) : a;
}

export const VEREDICTOS: Record<string, { label: string; cls: string }> = {
  correcto: { label: "Correcto", cls: "border-emerald-700 text-emerald-800 dark:text-emerald-300" },
  impreciso: { label: "Impreciso", cls: "border-amber-600 text-amber-800 dark:text-amber-300" },
  enganoso: { label: "Engañoso", cls: "border-orange-700 text-orange-800 dark:text-orange-300" },
  falso: { label: "Falso", cls: "border-rose-800 text-rose-800 dark:text-rose-300" },
  depende_de_como_se_mida: {
    label: "Depende de cómo se mida",
    cls: "border-sky-700 text-sky-800 dark:text-sky-300",
  },
  no_verificable: { label: "No verificable", cls: "border-zinc-500 text-zinc-700 dark:text-zinc-300" },
};

export const TONOS: Record<string, string> = {
  neutral: "Neutral",
  favorable: "Favorable",
  critico: "Crítico",
  mixto: "Mixto",
};
