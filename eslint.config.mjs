import globals from "globals";
import tseslint from "typescript-eslint";

// typescript-eslint loads the TypeScript compiler as a library, and
// TypeScript 7.0 has no stable programmatic API yet. The root
// "typescript" dependency is therefore @typescript/typescript6
// (6.0.2) for lint tooling only; each package typechecks with the
// pinned TypeScript 7.0.2 compiler. See the app system prompt,
// Section 3.
export default tseslint.config(
  {
    ignores: [
      "**/node_modules/**",
      "**/.next/**",
      "**/dist/**",
      "**/coverage/**",
      "**/playwright-report/**",
      "**/test-results/**",
      "**/next-env.d.ts",
    ],
  },
  ...tseslint.configs.recommended,
  {
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      globals: { ...globals.browser, ...globals.node },
    },
    rules: {
      "no-console": "error",
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
    },
  },
);
