"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";

export function AccountControls({ userId, optIn }: { userId: string; optIn: boolean }) {
  const [on, setOn] = useState(optIn);
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  async function toggle() {
    setBusy(true);
    const supabase = createClient();
    await supabase
      .from("user_settings")
      .upsert({ user_id: userId, historial_opt_in: !on, updated_at: new Date().toISOString() });
    setOn(!on);
    setBusy(false);
    router.refresh();
  }

  async function borrarTodo() {
    if (!confirm("¿Borrar tus guardados, historial, ratings y preferencias? No se puede deshacer.")) return;
    setBusy(true);
    const supabase = createClient();
    await Promise.all([
      supabase.from("reading_events").delete().eq("user_id", userId),
      supabase.from("user_saves").delete().eq("user_id", userId),
      supabase.from("user_outlet_ratings").delete().eq("user_id", userId),
    ]);
    await supabase.from("user_settings").delete().eq("user_id", userId);
    setOn(false);
    setBusy(false);
    router.refresh();
  }

  async function borrarHistorial() {
    setBusy(true);
    await createClient().from("reading_events").delete().eq("user_id", userId);
    setBusy(false);
    router.refresh();
  }

  async function logout() {
    await createClient().auth.signOut();
    router.push("/");
    router.refresh();
  }

  return (
    <section className="space-y-3 rounded-md border p-4">
      <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">Privacidad</h2>
      <label className="flex items-start gap-3 text-sm">
        <input type="checkbox" checked={on} onChange={toggle} disabled={busy} className="mt-1 h-4 w-4" />
        <span>
          Activar <strong>mi dieta informativa</strong>: registrar qué noticias leo aquí para ver el balance de
          medios que consumo. Es privado (solo tú lo ves) y puedes borrarlo cuando quieras.
        </span>
      </label>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={borrarHistorial} disabled={busy}>
          Borrar historial
        </Button>
        <Button variant="destructive" size="sm" onClick={borrarTodo} disabled={busy}>
          Borrar todos mis datos
        </Button>
        <Button variant="ghost" size="sm" onClick={logout}>
          Cerrar sesión
        </Button>
      </div>
    </section>
  );
}
