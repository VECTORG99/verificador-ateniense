"use client";

import Link from "next/link";
import { useState } from "react";
import { BUCKETS, bucketOf, type Bucket, type Outlet } from "@/lib/types";

export type SpectrumItem = { outlet: Outlet; personal?: number | null };

/** Barra de espectro: proporcion de cobertura por tramo; cada segmento es clickeable. */
export function SpectrumBar({ items, title = "Cobertura por espectro" }: { items: SpectrumItem[]; title?: string }) {
  const [open, setOpen] = useState<Bucket | null>(null);
  const total = items.length || 1;
  const groups = BUCKETS.map((b) => ({
    ...b,
    items: items.filter((i) => bucketOf(i.personal ?? i.outlet.espectro) === b.id),
  })).filter((g) => g.items.length > 0);

  // Porcentajes enteros que suman exactamente 100 (metodo del mayor resto)
  const raw = groups.map((g) => (g.items.length / total) * 100);
  const pct = raw.map(Math.floor);
  let rest = 100 - pct.reduce((a, b) => a + b, 0);
  raw
    .map((r, i) => [r - Math.floor(r), i] as const)
    .sort((a, b) => b[0] - a[0])
    .forEach(([, i]) => {
      if (rest > 0) {
        pct[i]++;
        rest--;
      }
    });

  const left = items.filter((i) => (i.outlet.espectro ?? 0) <= -0.5 && i.outlet.espectro !== null).length;
  const right = items.filter((i) => (i.outlet.espectro ?? 0) >= 0.5).length;
  const blind =
    items.length >= 2 && left === 0 && right > 0
      ? "Punto ciego: ningún medio de izquierda o centro-izquierda la cubre."
      : items.length >= 2 && right === 0 && left > 0
        ? "Punto ciego: ningún medio de derecha o centro-derecha la cubre."
        : null;

  const openGroup = groups.find((g) => g.id === open);

  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">{title}</h2>
        <span className="text-xs text-muted-foreground">{items.length} medios</span>
      </div>
      <div className="flex h-12 w-full overflow-hidden rounded-md border" role="list">
        {groups.map((g, i) => (
          <button
            key={g.id}
            role="listitem"
            onClick={() => setOpen(open === g.id ? null : g.id)}
            style={{ width: `${pct[i]}%`, background: g.color, color: g.text }}
            className={`flex min-w-[2.5rem] flex-col items-center justify-center px-1 text-[11px] leading-tight transition-opacity hover:opacity-90 ${open && open !== g.id ? "opacity-60" : ""}`}
            aria-label={`${g.label}: ${pct[i]}%, ${g.items.length} medios`}
          >
            <span className="font-semibold">{g.short}</span>
            <span>{pct[i]}%</span>
          </button>
        ))}
      </div>
      <div className="flex justify-between text-[10px] uppercase tracking-wider text-muted-foreground">
        <span>← Izquierda</span>
        <span>Centro</span>
        <span>Derecha →</span>
      </div>
      {blind && (
        <p className="rounded-md border border-dashed border-amber-600/60 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
          {blind}
        </p>
      )}
      {openGroup && (
        <div className="rounded-md border bg-muted/40 p-3 text-sm">
          <p className="mb-2 font-semibold">{openGroup.label}: por qué estos medios están aquí</p>
          <ul className="space-y-2">
            {openGroup.items.map(({ outlet, personal }) => (
              <li key={outlet.id}>
                <Link href={`/medio/${outlet.dominio}`} className="font-medium underline-offset-2 hover:underline">
                  {outlet.nombre}
                </Link>{" "}
                <span className="text-xs text-muted-foreground">
                  ({outlet.espectro === null ? "sin dato" : `estimación ${Number(outlet.espectro) > 0 ? "+" : ""}${outlet.espectro}`}
                  {personal !== undefined && personal !== null ? ` · tu rating ${personal}` : ""})
                </span>
                <ul className="ml-4 list-disc text-xs text-muted-foreground">
                  {(outlet.espectro_senales ?? []).map((s, k) => (
                    <li key={k}>
                      {s.detalle} {s.fuente && <em>— {s.fuente}</em>}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-muted-foreground">
            ¿No estás de acuerdo? Ajusta tu propia ubicación en la ficha de cada medio.
          </p>
        </div>
      )}
    </div>
  );
}
