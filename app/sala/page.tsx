"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import { createClient } from "@/lib/supabase/client";
import { SpectrumBar } from "@/components/spectrum-bar";
import type { Outlet } from "@/lib/types";

type Row = {
  id: string;
  titulo_neutral: string;
  created_at: string;
  story_articles: { article: { outlet: Outlet | null } | null }[];
};

export default function SalaPage() {
  const [stories, setStories] = useState<Row[]>([]);
  const [origin, setOrigin] = useState("");
  const [flash, setFlash] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async () => {
    const supabase = createClient();
    const since = new Date(Date.now() - 1000 * 60 * 60 * 12).toISOString();
    const { data } = await supabase
      .from("stories")
      .select("id, titulo_neutral, created_at, story_articles(article:articles(outlet:outlets(*)))")
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(30);
    setStories((data as unknown as Row[]) ?? []);
  }, []);

  useEffect(() => {
    setOrigin(window.location.origin);
    load();
    const supabase = createClient();
    const ch = supabase
      .channel("sala")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "stories" }, (p) => {
        setFlash((p.new as { id: string }).id);
        load();
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "story_articles" }, () => {
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(load, 400);
      })
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [load]);

  const outlets = stories.flatMap((s) =>
    s.story_articles.map((sa) => sa.article?.outlet).filter((o): o is Outlet => !!o),
  );

  return (
    <div className="grid gap-8 pt-8 lg:grid-cols-[1fr_320px]">
      <div className="space-y-8">
        <header>
          <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Sala en vivo</p>
          <h1 className="font-serif text-4xl font-bold sm:text-5xl">¿Qué está leyendo la sala?</h1>
          <p className="mt-2 text-lg text-muted-foreground">
            Escanea el QR y pega la última noticia que leíste hoy.
          </p>
        </header>

        <SpectrumBar items={outlets.map((o) => ({ outlet: o }))} title="Espectro agregado de la sala" />

        <section>
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
            Noticias analizadas ({stories.length})
          </h2>
          <ul className="space-y-3">
            {stories.map((s) => (
              <li
                key={s.id}
                className={`rounded-lg border p-4 transition-colors ${flash === s.id ? "animate-pulse border-amber-500" : ""}`}
              >
                <Link href={`/story/${s.id}`} className="font-serif text-2xl leading-snug hover:underline">
                  {s.titulo_neutral}
                </Link>
                <p className="text-sm text-muted-foreground">
                  {s.story_articles.length} medios ·{" "}
                  {new Date(s.created_at).toLocaleTimeString("es-CL", { timeStyle: "short" })}
                </p>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <aside className="order-first space-y-3 lg:order-none lg:sticky lg:top-8 lg:self-start">
        <div className="rounded-xl border bg-white p-5">
          {origin && <QRCodeSVG value={origin} size={280} className="h-auto w-full" />}
        </div>
        <p className="break-all text-center font-mono text-sm">{origin.replace(/^https?:\/\//, "")}</p>
      </aside>
    </div>
  );
}
