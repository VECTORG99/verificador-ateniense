import Link from "next/link";
import { Suspense } from "react";
import { AuthButton } from "./auth-button";
import { ThemeSwitcher } from "./theme-switcher";
import { hasEnvVars } from "@/lib/utils";

export function SiteHeader() {
  return (
    <header className="border-b">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4">
        <Link href="/" className="font-serif text-xl font-bold tracking-tight">
          Ateniense<span className="text-[#a85f33]">.</span>
        </Link>
        <nav className="flex items-center gap-3 text-sm">
          <Link href="/sala" className="hover:underline">Sala</Link>
          <Link href="/metodologia" className="hidden sm:inline hover:underline">Metodología</Link>
          {hasEnvVars && (
            <Suspense>
              <AuthButton />
            </Suspense>
          )}
          <ThemeSwitcher />
        </nav>
      </div>
    </header>
  );
}
