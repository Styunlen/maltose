import type { APIRoute } from "astro";

declare const __BUILD_COMMIT__: string;

export const prerender = false;

export const GET: APIRoute = () => {
  const commit =
    typeof __BUILD_COMMIT__ === "string" ? __BUILD_COMMIT__ : "unknown";
  return new Response(
    JSON.stringify({
      ok: true,
      service: "maltose-web",
      commit,
      uptime: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    }),
    {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      },
    },
  );
};
