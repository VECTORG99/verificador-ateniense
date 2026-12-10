"use client";

import Link from "next/link";
import { useState } from "react";
import { Bookmark, BookmarkCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

export function SaveButton({
  storyId,
  initialSaved,
  loggedIn,
}: {
  storyId: string;
  initialSaved: boolean;
  loggedIn: boolean;
}) {
  const [saved, setSaved] = useState(initialSaved);
  const [busy, setBusy] = useState(false);

  if (!loggedIn) {
    return (
      <Link href={`/auth/login?next=/story/${storyId}`} className="inline-flex items-center gap-1 underline">
        <Bookmark className="h-3.5 w-3.5" /> Entra para guardar
      </Link>
    );
  }

  async function toggle() {
    setBusy(true);
    const supabase = createClient();
    const { data } = await supabase.auth.getUser();
    if (!data.user) return setBusy(false);
    if (saved) {
      await supabase.from("user_saves").delete().eq("story_id", storyId).eq("user_id", data.user.id);
      setSaved(false);
    } else {
      await supabase.from("user_saves").insert({ story_id: storyId, user_id: data.user.id });
      setSaved(true);
    }
    setBusy(false);
  }

  return (
    <button onClick={toggle} disabled={busy} className="inline-flex items-center gap-1 rounded border px-2 py-1 text-foreground">
      {saved ? <BookmarkCheck className="h-3.5 w-3.5" /> : <Bookmark className="h-3.5 w-3.5" />}
      {saved ? "Guardada" : "Guardar"}
    </button>
  );
}
