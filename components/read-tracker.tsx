"use client";

import { useEffect } from "react";
import { createClient } from "@/lib/supabase/client";

/** Registra lectura SOLO si el usuario activo el opt-in (la politica RLS tambien lo exige). */
export function ReadTracker({ articleId }: { articleId?: string }) {
  useEffect(() => {
    if (!articleId) return;
    const supabase = createClient();
    (async () => {
      const { data } = await supabase.auth.getUser();
      if (!data.user) return;
      const { data: s } = await supabase
        .from("user_settings")
        .select("historial_opt_in")
        .eq("user_id", data.user.id)
        .maybeSingle();
      if (!s?.historial_opt_in) return;
      await supabase.from("reading_events").insert({ user_id: data.user.id, article_id: articleId });
    })();
  }, [articleId]);
  return null;
}
