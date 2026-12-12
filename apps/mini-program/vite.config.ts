import { defineConfig } from "vite";
import uniPlugin from "@dcloudio/vite-plugin-uni";

// @dcloudio/vite-plugin-uni is CJS-only. Under Node's native ESM interop the
// default import can be the CJS namespace object (`{ default: fn }`), while
// Bun/Vite's interop returns the function directly. Normalize both shapes.
const uni = (
  typeof uniPlugin === "function"
    ? uniPlugin
    : (uniPlugin as unknown as { default: typeof uniPlugin }).default
) as typeof uniPlugin;

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [uni()],
});
