import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Independent build for the WordPress admin app (ADR-0044). Reuses the
// project's React/Tailwind dependencies and the brand tokens from
// src/styles/tailwind.css, but compiles a self-contained admin.js/admin.css
// into wordpress-theme/assets/admin/ (committed to the repo; the theme
// enqueues it only on its top-level menu page).
const root = path.dirname(fileURLToPath(import.meta.url));

/**
 * WordPress loads admin.js as a classic script, not an ES module. Wrap the
 * bundle in an IIFE after Vite emits it so top-level vars (notably `wp`) stay
 * scoped and cannot overwrite WordPress globals like window.wp. Keeping the
 * normal ESM build lets Vite emit admin.css separately instead of injecting
 * styles from JS.
 */
function wrapAdminBundleIife() {
  return {
    name: "maltose-wrap-admin-bundle-iife",
    apply: "build" as const,
    enforce: "post" as const,
    closeBundle() {
      const file = path.resolve(root, "../../wordpress-theme/assets/admin/admin.js");
      if (!fs.existsSync(file)) return;
      const code = fs.readFileSync(file, "utf8");
      if (code.startsWith("(function(){")) return;
      fs.writeFileSync(file, `(function(){\n${code}\n})();\n`);
    },
  };
}

export default defineConfig({
  root,
  // The repo's public/ belongs to the web app; never copy it.
  publicDir: false,
  plugins: [react(), tailwindcss(), wrapAdminBundleIife()],
  resolve: {
    alias: {
      "@": path.resolve(root, "src"),
    },
  },
  build: {
    outDir: "../../wordpress-theme/assets/admin",
    emptyOutDir: true,
    rollupOptions: {
      input: path.resolve(root, "src/main.tsx"),
      output: {
        entryFileNames: "admin.js",
        assetFileNames: (assetInfo) =>
          assetInfo.names?.some((name) => name.endsWith(".css"))
            ? "admin.css"
            : "assets/[name]-[hash][extname]",
      },
    },
  },
});
