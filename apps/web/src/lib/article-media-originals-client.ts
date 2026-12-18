/**
 * Compatibility wrapper — browser media-original lookups now live in
 * `@/api/web/media` and use the shared browser client.
 */
export {
  fetchArticleMediaOriginals,
  type ClientMediaOriginal,
} from "@/api/web/media";
