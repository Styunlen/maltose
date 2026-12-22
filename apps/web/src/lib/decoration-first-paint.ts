import type { DecorationSnapshot } from "@maltose/core/decorations";

declare global {
  interface Window {
    __maltoseDecorationBoot?: {
      request: Promise<{ data: unknown; received: number } | null>;
      cancel: () => void;
    };
  }
}

export async function requestDecorationState(suffix: string) {
  const response = await fetch(`/api/decorations/state${suffix}`, {
    cache: "no-store",
    credentials: "same-origin",
  });
  if (!response.ok) return null;
  const data: unknown = await response.json();
  return { data, received: performance.now() };
}

// Only a confirmed public response may renew this hint. Never persist a
// preview, visitor choices, or the rest of the schedule here.
export function rememberDecorationPalette(
  snapshot: DecorationSnapshot,
  elapsed: number,
) {
  const key = document.documentElement.dataset.decorationHint;
  if (!key) return;
  const pack = snapshot.current;
  const remaining = Math.min(
    300_000,
    (pack?.endsAt ?? Infinity) - snapshot.serverNow,
    (snapshot.upcoming[0]?.at ?? Infinity) - snapshot.serverNow,
  ) - elapsed;
  try {
    if (pack?.settings?.palette !== true || !pack.segmentKey || !(remaining > 0)) {
      localStorage.removeItem(key);
      return;
    }
    localStorage.setItem(key, JSON.stringify({
      packId: pack.packId,
      segmentKey: pack.segmentKey,
      until: Date.now() + remaining,
    }));
  } catch {
    // Reader storage is optional. The live state still takes precedence.
  }
}
