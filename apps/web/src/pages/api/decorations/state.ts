import type { APIRoute } from "astro";
import { getDecorationEnvironment } from "@/lib/decorations-env";
import { getDecorationSnapshot } from "@/lib/decorations-server";

export const prerender = false;

export const GET: APIRoute = async ({ url }) => {
  const env = getDecorationEnvironment(url.hostname);
  const expectedFingerprint = url.searchParams.get("v");
  const snapshot = await getDecorationSnapshot(env, {
    expectedFingerprint: expectedFingerprint || null,
  });
  return new Response(JSON.stringify(snapshot), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store, no-cache, must-revalidate",
      Pragma: "no-cache",
      "CDN-Cache-Control": "no-store",
      "X-Robots-Tag": "noindex",
    },
  });
};
