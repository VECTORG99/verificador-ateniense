"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

function LoginInner() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const next = useSearchParams().get("next") ?? "/";

  async function magic(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}` },
    });
    setBusy(false);
    if (error) setError(error.message);
    else setSent(true);
  }

  async function anon() {
    setBusy(true);
    setError(null);
    const supabase = createClient();
    const { error } = await supabase.auth.signInAnonymously();
    setBusy(false);
    if (error) return setError(error.message);
    router.push(next);
    router.refresh();
  }

  return (
    <div className="mx-auto max-w-sm space-y-6 pt-12">
      <h1 className="font-serif text-3xl font-bold">Entrar</h1>
      {sent ? (
        <p className="rounded-md border p-4 text-sm">
          Te enviamos un enlace a <strong>{email}</strong>. Ábrelo desde este mismo dispositivo para entrar.
        </p>
      ) : (
        <form onSubmit={magic} className="space-y-3">
          <Label htmlFor="email">Tu email</Label>
          <Input
            id="email"
            type="email"
            required
            placeholder="nombre@correo.cl"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="h-12"
          />
          <Button type="submit" className="h-12 w-full" disabled={busy}>
            Enviarme un enlace mágico
          </Button>
        </form>
      )}
      <div className="flex items-center gap-3 text-xs text-muted-foreground">
        <span className="h-px flex-1 bg-border" /> o <span className="h-px flex-1 bg-border" />
      </div>
      <Button variant="outline" className="h-12 w-full" onClick={anon} disabled={busy}>
        Probar sin cuenta
      </Button>
      {error && <p className="text-sm text-rose-700">{error}</p>}
      <p className="text-xs text-muted-foreground">
        Solo guardamos lo que tú decides guardar. Tu historial de lectura es opcional, privado y borrable.
      </p>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginInner />
    </Suspense>
  );
}
