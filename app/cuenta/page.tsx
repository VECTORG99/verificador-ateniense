import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { AccountControls } from "@/components/account-controls";
import { bucketInfo, bucketOf } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function CuentaPage() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  const user = auth.user;
  if (!user) redirect("/auth/login?next=/cuenta");

  const [{ data: saves }, { data: settings }, { data: events }, { data: ratings }] = await Promise.all([
    supabase
      .from("user_saves")
      .select("created_at, story:stories(id, titulo_neutral)")
      .order("created_at", { ascending: false }),
    supabase.from("user_settings").select("historial_opt_in").maybeSingle(),
    supabase
      .from("reading_events")
      .select("id, ts, article:articles(titulo, url, outlet:outlets(nombre, espectro))")
      .order("ts", { ascending: false })
      .limit(50),
    supabase.from("user_outlet_ratings").select("espectro_personal, outlet:outlets(nombre, dominio)"),
  ]);

  // "Mi dieta informativa": distribucion por tramo de lo leido
  const dieta: Record<string, number> = {};
  for (const e of events ?? []) {
    const o = (e.article as unknown as { outlet: { espectro: number | null } | null })?.outlet;
    const b = bucketOf(o?.espectro);
    dieta[b] = (dieta[b] ?? 0) + 1;
  }

  return (
    <div className="mx-auto max-w-3xl space-y-10 pt-8">
      <header className="space-y-1">
        <h1 className="font-serif text-3xl font-bold">Mi cuenta</h1>
        <p className="text-sm text-muted-foreground">
          {user.is_anonymous ? "Sesión de prueba (sin email)" : user.email}
        </p>
      </header>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">Noticias guardadas</h2>
        {!saves?.length ? (
          <p className="text-sm text-muted-foreground">Aún no guardas noticias.</p>
        ) : (
          <ul className="divide-y">
            {saves.map((s) => {
              const st = s.story as unknown as { id: string; titulo_neutral: string };
              return (
                <li key={st.id} className="py-2">
                  <Link href={`/story/${st.id}`} className="font-serif hover:underline">{st.titulo_neutral}</Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <AccountControls userId={user.id} optIn={!!settings?.historial_opt_in} />

      {settings?.historial_opt_in && (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">Mi dieta informativa</h2>
          <div className="flex flex-wrap gap-2 text-xs">
            {Object.entries(dieta).map(([b, n]) => {
              const info = bucketInfo(b as never);
              return (
                <span key={b} className="rounded px-2 py-1" style={{ background: info.color, color: info.text }}>
                  {info.label}: {n}
                </span>
              );
            })}
          </div>
          <ul className="divide-y text-sm">
            {(events ?? []).map((e) => {
              const a = e.article as unknown as { titulo: string; url: string; outlet: { nombre: string } | null };
              return (
                <li key={e.id} className="py-1.5">
                  {a?.titulo} <span className="text-xs text-muted-foreground">· {a?.outlet?.nombre}</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section className="space-y-2">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">Mis ratings de medios</h2>
        {!ratings?.length ? (
          <p className="text-sm text-muted-foreground">No has ajustado ningún medio.</p>
        ) : (
          <ul className="text-sm">
            {ratings.map((r, i) => {
              const o = r.outlet as unknown as { nombre: string; dominio: string };
              return (
                <li key={i}>
                  <Link href={`/medio/${o.dominio}`} className="underline">{o.nombre}</Link>:{" "}
                  {bucketInfo(bucketOf(Number(r.espectro_personal))).label}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
