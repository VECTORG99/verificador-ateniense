"use client";

import Link from "next/link";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { BUCKETS } from "@/lib/types";

const OPTIONS = [-2, -1, 0, 1, 2];

export function OutletRating({
  outletId,
  initial,
  loggedIn,
}: {
  outletId: string;
  initial: number | null;
  loggedIn: boolean;
}) {
  const [value, setValue] = useState<number | null>(initial);
  const [msg, setMsg] = useState<string | null>(null);

  async function save(v: number | null) {
    const supabase = createClient();
    const { data } = await supabase.auth.getUser();
    if (!data.user) return;
    if (v === null) {
      await supabase.from("user_outlet_ratings").delete().eq("outlet_id", outletId).eq("user_id", data.user.id);
    } else {
      await supabase
        .from("user_outlet_ratings")
        .upsert({ outlet_id: outletId, user_id: data.user.id, espectro_personal: v, updated_at: new Date().toISOString() });
    }
    setValue(v);
    setMsg("Guardado. Solo tú ves este rating.");
  }

  return (
    <section className="space-y-2 rounded-md border border-dashed p-4">
      <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">¿Discrepas? Tu ubicación personal</h2>
      {!loggedIn ? (
        <p className="text-sm">
          <Link href="/auth/login" className="underline">Entra</Link> para guardar tu propio rating de este medio.
        </p>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            {OPTIONS.map((o, i) => (
              <button
                key={o}
                onClick={() => save(o)}
                className={`rounded border px-2 py-1 text-xs ${value === o ? "ring-2 ring-foreground" : ""}`}
                style={{ background: BUCKETS[i].color, color: BUCKETS[i].text }}
              >
                {BUCKETS[i].label}
              </button>
            ))}
            {value !== null && (
              <button onClick={() => save(null)} className="text-xs underline">
                Quitar mi rating
              </button>
            )}
          </div>
          {msg && <p className="text-xs text-muted-foreground">{msg}</p>}
        </>
      )}
    </section>
  );
}
