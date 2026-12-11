import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({
  baseDirectory: __dirname,
});

const eslintConfig = [
  { ignores: [".next/**", "node_modules/**", "next-env.d.ts", ".vercel/**"] },
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    // Codigo Deno de Edge Functions: tipos de supabase-js/Supabase.ai sin declaraciones locales.
    files: ["supabase/functions/**/*.ts"],
    rules: { "@typescript-eslint/no-explicit-any": "off" },
  },
];

export default eslintConfig;
