// 3.29 (6.8 QA #11): the home page's "N entities · N blocks · N anchored"
// line. Fed by the api's GET /stats/public. Anything that isn't a clean
// answer (error, wrong shape, negative or fractional numbers) returns null
// and the page hides the counters — it never shows "—" or a made-up number.

export interface PublicStats {
  entities: number;
  blocks: number;
  media_anchored: number;
}

const isCount = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;

export function parsePublicStats(raw: unknown): PublicStats | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (!isCount(r.entities) || !isCount(r.blocks) || !isCount(r.media_anchored)) return null;
  return { entities: r.entities, blocks: r.blocks, media_anchored: r.media_anchored };
}

const n = (count: number, one: string, many: string) => `${count.toLocaleString("en-US")} ${count === 1 ? one : many}`;

export function evidenceCountsText(s: PublicStats): string {
  return [
    n(s.entities, "entity", "entities"),
    n(s.blocks, "block", "blocks"),
    n(s.media_anchored, "file anchored", "files anchored"),
  ].join(" · ");
}
