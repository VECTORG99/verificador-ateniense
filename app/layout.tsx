import type { Metadata } from "next";
import { Geist, Source_Serif_4 } from "next/font/google";
import { ThemeProvider } from "next-themes";
import { SiteHeader } from "@/components/site-header";
import "./globals.css";

const defaultUrl = process.env.VERCEL_URL
  ? `https://${process.env.VERCEL_URL}`
  : "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(defaultUrl),
  title: "Verificador Ateniense",
  description: "Una noticia, todos los medios, tu criterio.",
};

const sans = Geist({ variable: "--font-sans", display: "swap", subsets: ["latin"] });
const serif = Source_Serif_4({ variable: "--font-serif", display: "swap", subsets: ["latin"] });

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es-CL" suppressHydrationWarning>
      <body className={`${sans.variable} ${serif.variable} font-sans antialiased`}>
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
          <SiteHeader />
          <main className="mx-auto w-full max-w-6xl px-4 pb-16">{children}</main>
          <footer className="mx-auto max-w-6xl border-t px-4 py-8 text-xs text-muted-foreground">
            Ateniense sugiere; tú decides. Solo mostramos título, extracto breve y análisis propio, con
            enlace al original. Clasificamos medios y artículos, nunca personas.{" "}
            <a href="/privacidad" className="underline underline-offset-2">Privacidad</a> ·{" "}
            <a href="/metodologia" className="underline underline-offset-2">Metodología</a>
          </footer>
        </ThemeProvider>
      </body>
    </html>
  );
}
