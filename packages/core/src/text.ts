/**
 * Count "words" for CJK + latin mixed content: every CJK character counts as
 * one word, latin text counts whitespace-separated tokens. Shared by the web
 * article/stats pages and the mini-program meta row.
 */
export function countContentWords(html: string): number {
  if (!html) return 0;
  const text = html
    .replace(/<[^>]*>/g, " ")
    .replace(/&[a-zA-Z#0-9]+;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const cjk = text.match(/[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff]/g) || [];
  const cjkCount = cjk.length;
  const latin = text
    .replace(/[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff]/g, " ")
    .split(/\s+/)
    .filter((word) => word.length > 0).length;
  return cjkCount + latin;
}
