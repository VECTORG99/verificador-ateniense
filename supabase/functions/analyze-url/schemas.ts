// Schemas de salida del LLM (tal cual la especificacion) + validador minimo.

export type JsonSchema = {
  type?: string | string[];
  required?: string[];
  properties?: Record<string, JsonSchema>;
  items?: JsonSchema;
  enum?: string[];
  description?: string;
};

export const ARTICLE_ANALYSIS_SCHEMA: JsonSchema = {
  type: "object",
  required: ["tono", "encuadre", "lenguaje_cargado", "titulo", "cifras", "datos_exclusivos"],
  properties: {
    tono: { type: "string", enum: ["neutral", "favorable", "critico", "mixto"] },
    tono_hacia: { type: "string" },
    encuadre: {
      type: "string",
      description: "ej: economico, seguridad, conflicto politico, humano, institucional",
    },
    lenguaje_cargado: {
      type: "array",
      items: {
        type: "object",
        required: ["frase", "por_que"],
        properties: { frase: { type: "string" }, por_que: { type: "string" } },
      },
    },
    titulo: {
      type: "object",
      required: ["posible_enganoso", "explicacion"],
      properties: {
        posible_enganoso: { type: "boolean" },
        explicacion: { type: "string" },
        cita_titulo: { type: "string" },
        cita_cuerpo: { type: "string" },
      },
    },
    cifras: {
      type: "array",
      items: {
        type: "object",
        required: ["afirmacion", "cita", "veredicto"],
        properties: {
          afirmacion: { type: "string" },
          cita: { type: "string" },
          veredicto: {
            type: "string",
            enum: [
              "correcto",
              "impreciso",
              "enganoso",
              "falso",
              "depende_de_como_se_mida",
              "no_verificable",
            ],
          },
          explicacion: { type: "string" },
          fuente_oficial_url: { type: "string" },
        },
      },
    },
    datos_exclusivos: { type: "array", items: { type: "string" } },
  },
};

export const STORY_SUMMARY_SCHEMA: JsonSchema = {
  type: "object",
  required: ["titulo_neutral", "resumen_neutral", "coincidencias", "diferencias"],
  properties: {
    titulo_neutral: { type: "string" },
    resumen_neutral: { type: "string" },
    coincidencias: { type: "array", items: { type: "string" } },
    diferencias: {
      type: "array",
      items: {
        type: "object",
        properties: { medio: { type: "string" }, diferencia: { type: "string" } },
      },
    },
    punto_ciego: { type: ["string", "null"] },
  },
};

export const RELATED_SCHEMA: JsonSchema = {
  type: "object",
  required: ["articulos"],
  properties: {
    articulos: {
      type: "array",
      items: {
        type: "object",
        required: ["url"],
        properties: {
          url: { type: "string" },
          medio: { type: "string" },
          titulo: { type: "string" },
        },
      },
    },
  },
};

function typeOf(v: unknown): string {
  if (v === null) return "null";
  if (Array.isArray(v)) return "array";
  if (typeof v === "number") return Number.isInteger(v) ? "integer" : "number";
  return typeof v;
}

/** Devuelve lista de errores (vacia = valido). */
export function validate(value: unknown, schema: JsonSchema, path = "$"): string[] {
  const errors: string[] = [];
  if (schema.type) {
    const allowed = Array.isArray(schema.type) ? schema.type : [schema.type];
    const t = typeOf(value);
    const ok = allowed.some((a) => a === t || (a === "number" && t === "integer"));
    if (!ok) return [`${path}: se esperaba ${allowed.join("|")}, llego ${t}`];
  }
  if (schema.enum && !schema.enum.includes(value as string)) {
    errors.push(`${path}: valor '${String(value)}' fuera de enum`);
  }
  if (typeOf(value) === "object" && schema.properties) {
    const obj = value as Record<string, unknown>;
    for (const r of schema.required ?? []) {
      if (!(r in obj) || obj[r] === undefined) errors.push(`${path}.${r}: requerido`);
    }
    for (const [k, sub] of Object.entries(schema.properties)) {
      if (k in obj && obj[k] !== undefined) errors.push(...validate(obj[k], sub, `${path}.${k}`));
    }
  }
  if (typeOf(value) === "array" && schema.items) {
    (value as unknown[]).forEach((item, i) =>
      errors.push(...validate(item, schema.items!, `${path}[${i}]`))
    );
  }
  return errors;
}

/** Convierte al subconjunto OpenAPI que acepta Gemini (responseSchema). */
export function toGeminiSchema(schema: JsonSchema): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (schema.type) {
    if (Array.isArray(schema.type)) {
      const nonNull = schema.type.filter((t) => t !== "null");
      out.type = (nonNull[0] ?? "string").toUpperCase();
      if (schema.type.includes("null")) out.nullable = true;
    } else {
      out.type = schema.type.toUpperCase();
    }
  }
  if (schema.enum) out.enum = schema.enum;
  if (schema.description) out.description = schema.description;
  if (schema.required) out.required = schema.required;
  if (schema.properties) {
    out.properties = Object.fromEntries(
      Object.entries(schema.properties).map(([k, v]) => [k, toGeminiSchema(v)]),
    );
  }
  if (schema.items) out.items = toGeminiSchema(schema.items);
  return out;
}
