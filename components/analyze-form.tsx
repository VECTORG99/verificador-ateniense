"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Check, Loader2 } from "lucide-react";

const STEPS = [
  { at: 0, label: "Extrayendo la noticia" },
  { at: 4, label: "Buscando la misma noticia en otros medios" },
  { at: 14, label: "Analizando tono, encuadre, títulos y cifras" },
  { at: 28, label: "Redactando el resumen neutral" },
];

export function AnalyzeForm({ compact = false }: { compact?: boolean }) {
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  useEffect(() => {
    if (!loading) return;
    const t0 = Date.now();
    const id = setInterval(() => setElapsed((Date.now() - t0) / 1000), 500);
    return () => clearInterval(id);
  }, [loading]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      new URL(url.trim());
    } catch {
      setError("Pega un enlace válido (https://...)");
      return;
    }
    setLoading(true);
    setElapsed(0);
    const supabase = createClient();
    const { data, error } = await supabase.functions.invoke("analyze-url", {
      body: { url: url.trim() },
    });
    if (error || !data?.story_id) {
      let msg = "No pudimos analizar la noticia. Intenta de nuevo.";
      try {
        // FunctionsHttpError trae la respuesta en context
        const ctx = (error as { context?: Response })?.context;
        const body = ctx ? await ctx.json() : null;
        if (body?.error) msg = body.error;
      } catch {
        /* sin cuerpo */
      }
      setError(msg);
      setLoading(false);
      return;
    }
    router.push(`/story/${data.story_id}`);
  }

  const current = STEPS.filter((s) => elapsed >= s.at).length - 1;

  return (
    <form onSubmit={onSubmit} className="w-full space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input
          type="url"
          inputMode="url"
          placeholder="Pega el link de una noticia chilena"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          disabled={loading}
          className={compact ? "h-10" : "h-12 text-base"}
          required
        />
        <Button type="submit" disabled={loading} className={compact ? "h-10" : "h-12 px-6 text-base"}>
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Comparar medios"}
        </Button>
      </div>
      {loading && (
        <ol className="space-y-1 text-sm" aria-live="polite">
          {STEPS.map((s, i) => (
            <li
              key={s.label}
              className={i <= current ? "flex items-center gap-2" : "flex items-center gap-2 text-muted-foreground/50"}
            >
              {i < current ? (
                <Check className="h-4 w-4 text-emerald-600" />
              ) : i === current ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <span className="inline-block h-4 w-4" />
              )}
              {s.label}
            </li>
          ))}
          <li className="text-xs text-muted-foreground">{Math.round(elapsed)} s</li>
        </ol>
      )}
      {error && <p className="text-sm text-rose-700 dark:text-rose-400">{error}</p>}
    </form>
  );
}
