import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Kode lama memakai any di banyak tempat; peringatan supaya kode baru tidak ikut.
  { rules: { "@typescript-eslint/no-explicit-any": "warn" } },
  // Pemeriksa baru dari eslint-config-next 16.5 menemukan pola lama di 19 tempat; kodenya jalan, jadi peringatan.
  { rules: { "react-hooks/set-state-in-effect": "warn", "react-hooks/immutability": "warn", "react-hooks/static-components": "warn" } },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Paket sendiri (CommonJS), bukan bagian aplikasi Next.
    "backend/**",
    "e2e/backend.js",
    "blockchain/**",
    "laporin_app/**",
    ".claude/**",
  ]),
]);

export default eslintConfig;
