/**
 * Catch-all (`[...uri].astro`) route policy for WordPress URI nodes.
 *
 * Only content node types with an Astro template are renderable. Everything
 * else (attachments handled by MediaDetail, taxonomies without a template,
 * unknown GraphQL types, or `null`) must fall through to 404 instead of
 * rendering an empty page or triggering document-slot fetches.
 */
export type CatchAllRouteKind = "single" | "archive" | "media";

const KIND_BY_TYPENAME: Record<string, CatchAllRouteKind> = {
  Post: "single",
  Page: "single",
  Category: "archive",
  Tag: "archive",
  MediaItem: "media",
};

export function catchAllKindFor(node: any): CatchAllRouteKind | null {
  const typename = node?.__typename;
  if (typeof typename !== "string") return null;
  return KIND_BY_TYPENAME[typename] ?? null;
}

/** Singular nodes use the postId document-slot transport. */
export function isCatchAllSingular(node: any): boolean {
  const kind = catchAllKindFor(node);
  return kind === "single" || kind === "media";
}
