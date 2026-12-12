// Politica de datos en un solo lugar: la usan /privacidad, /cuenta y los tests.

export const PRIVACY_CONTACT = "dh8939693@gmail.com";
export const PRIVACY_UPDATED = "2026-12-12";

/** Plazos de conservacion (deben coincidir con las tareas pg_cron de las migraciones). */
export const RETENTION = {
  cuentasAnonimasDias: 30, // ateniense-anonimos-limpiar
  eventosLimiteTasaHoras: 24, // ateniense-rate-limit-limpiar
  colaIngestaDias: 7, // ateniense-limpiar
} as const;

export type DataItem = { dato: string; finalidad: string; conservacion: string; quien: string };

export const PERSONAL_DATA: DataItem[] = [
  {
    dato: "Email (si inicias sesión con enlace mágico)",
    finalidad: "Identificar tu cuenta y enviarte el enlace de acceso",
    conservacion: "Hasta que elimines tu cuenta",
    quien: "Solo tú y el sistema de autenticación",
  },
  {
    dato: "Identificador de sesión de prueba (sin email)",
    finalidad: "Probar la app sin registrarte",
    conservacion: `${RETENTION.cuentasAnonimasDias} días sin uso, luego se elimina con sus datos`,
    quien: "Solo tú",
  },
  {
    dato: "Noticias guardadas, ratings de medios y preferencias",
    finalidad: "Funciones de tu cuenta",
    conservacion: "Hasta que las borres o elimines tu cuenta",
    quien: "Solo tú (Row Level Security)",
  },
  {
    dato: "Historial de lectura (“mi dieta informativa”)",
    finalidad: "Mostrarte el balance de medios que lees",
    conservacion: "Solo si lo activas; lo borras cuando quieras",
    quien: "Solo tú (Row Level Security)",
  },
  {
    dato: "Hash de tu IP (nunca la IP en claro)",
    finalidad: "Limitar abusos (demasiadas solicitudes)",
    conservacion: `${RETENTION.eventosLimiteTasaHoras} horas`,
    quien: "Nadie desde la app; solo el sistema",
  },
];

export const PROCESSORS = [
  { nombre: "Supabase", rol: "Base de datos, autenticación y funciones", ubicacion: "São Paulo, Brasil (sa-east-1)" },
  { nombre: "Vercel", rol: "Hosting de la web", ubicacion: "Estados Unidos y red global" },
  { nombre: "GitHub", rol: "Código fuente (sin datos de usuarios)", ubicacion: "Estados Unidos" },
];

/** Nombre del archivo de exportacion: ateniense-mis-datos-AAAA-MM-DD.json */
export function exportFilename(d: Date = new Date()): string {
  return `ateniense-mis-datos-${d.toISOString().slice(0, 10)}.json`;
}

/** Texto exacto que hay que escribir para confirmar la eliminacion de la cuenta. */
export const DELETE_CONFIRM_WORD = "ELIMINAR";

export function isDeleteConfirmed(input: string | null | undefined): boolean {
  return (input ?? "").trim().toUpperCase() === DELETE_CONFIRM_WORD;
}
