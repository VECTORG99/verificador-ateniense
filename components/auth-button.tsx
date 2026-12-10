import Link from "next/link";
import { Button } from "./ui/button";
import { createClient } from "@/lib/supabase/server";

export async function AuthButton() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const user = data?.claims;

  return user ? (
    <Button asChild size="sm" variant="outline">
      <Link href="/cuenta">Mi cuenta</Link>
    </Button>
  ) : (
    <Button asChild size="sm">
      <Link href="/auth/login">Entrar</Link>
    </Button>
  );
}
