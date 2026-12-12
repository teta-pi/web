// Proof signals shown on public pages (3.28, known-issues §6.8 finding 6).
//
// Two facts per media row are real and checkable by anyone:
//   - device_signature_verified: the api verified an ECDSA P-256 signature
//     over the capture's hash with the paired Pi CAM's registered key
//     (api 1.29, Pi CAM 14.12).
//   - bitcoin_confirmed: the hash is anchored in a Bitcoin block, and the
//     api serves the detached OpenTimestamps file at ots_proof_url (api 1.34).
// c2pa_verified is NOT one of them: it is gated off server-side (S-26) and
// must not be rendered as a trust claim (3.26).
//
// Every count on a page is derived from these helpers, so the attestation
// bar, the facts strip and the per-block seals can never disagree again
// ("0 of 4 signed" next to "1 SIGNED BLOCKS" was the bug).
//
// Pure module: no React, no fetch, so it is unit-tested with node:test
// (src/lib/proofSignals.test.ts, `npm test`).

export interface SignalMedia {
  device_signature_verified?: boolean;
  bitcoin_confirmed: boolean;
}

export interface SignalBlock {
  media: SignalMedia[];
}

export interface SignalCounts {
  blocks: number;
  media: number;
  deviceSigned: number; // media rows with a verified device signature
  anchored: number; // media rows confirmed in a Bitcoin block
  deviceSignedBlocks: number; // blocks with at least one device-signed media
  anchoredBlocks: number; // blocks with at least one anchored media
}

export function countSignals(blocks: SignalBlock[]): SignalCounts {
  const media = blocks.flatMap((b) => b.media);
  return {
    blocks: blocks.length,
    media: media.length,
    deviceSigned: media.filter((m) => m.device_signature_verified === true).length,
    anchored: media.filter((m) => m.bitcoin_confirmed).length,
    deviceSignedBlocks: blocks.filter((b) => b.media.some((m) => m.device_signature_verified === true)).length,
    anchoredBlocks: blocks.filter((b) => b.media.some((m) => m.bitcoin_confirmed)).length,
  };
}

export type BlockMark = "device" | "btc";

export function blockMarksFor(block: SignalBlock): BlockMark[] {
  const marks: BlockMark[] = [];
  if (block.media.some((m) => m.device_signature_verified === true)) marks.push("device");
  if (block.media.some((m) => m.bitcoin_confirmed)) marks.push("btc");
  return marks;
}

// ---- .ots links ----
//
// The api emits ots_proof_url only when the caller may fetch the file
// (1.34c). The web never builds this URL itself; it only passes on what the
// api said, and only if it is an https (or same-host http for local dev)
// URL pointing at the api's own host. Anything else is dropped, so a bad
// value can never become a javascript: or off-site link.
export function safeOtsUrl(raw: unknown, apiBase: string): string | null {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > 2048) return null;
  let url: URL;
  let base: URL;
  try {
    url = new URL(raw);
    base = new URL(apiBase);
  } catch {
    return null;
  }
  if (url.host !== base.host) return null;
  if (url.protocol !== "https:" && !(url.protocol === "http:" && base.protocol === "http:")) return null;
  if (!url.pathname.endsWith("/proof.ots")) return null;
  return url.toString();
}

export interface ProofPayload {
  bitcoin_proofs?: Array<{ media_id?: unknown; ots_proof_url?: unknown }>;
}

// media_id -> .ots URL, from GET /businesses/{id}/proof.
export function otsUrlsByMediaId(proof: ProofPayload | null | undefined, apiBase: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const p of proof?.bitcoin_proofs ?? []) {
    if (typeof p.media_id !== "string") continue;
    const url = safeOtsUrl(p.ots_proof_url, apiBase);
    if (url) out[p.media_id] = url;
  }
  return out;
}

// The public by-slug payload carries no media id, but its media_url is the
// same per-row storage path GET /businesses/{id}/blocks returns as
// storage_url (with the id). Map storage path -> media id so the public page
// can find each row's .ots link.
export function mediaIdsByStorageUrl(
  blocks: Array<{ media?: Array<{ id?: unknown; storage_url?: unknown }> }> | null | undefined,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const b of blocks ?? []) {
    for (const m of b.media ?? []) {
      if (typeof m.id === "string" && typeof m.storage_url === "string" && m.storage_url) out[m.storage_url] = m.id;
    }
  }
  return out;
}

export function shortHash(hash: string | null | undefined): string {
  if (!hash) return "no hash";
  const h = hash.replace(/^sha256:/, "");
  return h.length > 18 ? `sha256:${h.slice(0, 10)}…${h.slice(-6)}` : `sha256:${h}`;
}
