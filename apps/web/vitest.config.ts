import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const root = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const dirs = "{app,lib,server,components,lint}";

// Two projects: jsdom is only set up for component tests (`*.test.tsx`). Plain `*.test.ts` files
// (server actions, repositories, jobs, lint rules, …) run in Node, which skips the jsdom start-up
// that used to be ~40 % of this suite's run time. A `.ts` test that needs a DOM can opt in with a
// `// @vitest-environment jsdom` comment at the top of the file.
export default defineConfig({
  oxc: { jsx: { runtime: "automatic" } },
  resolve: { alias: { "@/": root("./"), "@messages/": root("../../messages/") } },
  test: {
    projects: [
      {
        extends: true,
        test: { name: "node", environment: "node", include: [`${dirs}/**/*.test.ts`] },
      },
      {
        extends: true,
        test: {
          name: "dom",
          environment: "jsdom",
          include: [`${dirs}/**/*.test.tsx`],
          setupFiles: ["./vitest.setup.ts"],
        },
      },
    ],
  },
});
