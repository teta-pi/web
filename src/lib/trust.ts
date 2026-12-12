import type { VerificationLevel } from "@/lib/types";

// 1.38 — the trust level is computed ONCE, in the api
// (api/app/services/trust_level.py, stored as businesses.verification_level and
// served as `verification_level` / `trust_level`). The web only maps that value
// to its L{n} label; it never derives a level of its own. Same order as the
// api's LEVEL_ORDER: none=L0 … live=L6.
export const TRUST_ORDER: VerificationLevel[] = ["none", "registry", "email", "domain", "partial", "full", "live"];

export function trustOrdinal(level: string | null | undefined): number {
  if (!level) return 0;
  const i = TRUST_ORDER.indexOf(level as VerificationLevel);
  return i < 0 ? 0 : i;
}

export function trustLabel(level: string | null | undefined): string {
  const n = trustOrdinal(level);
  return n === 0 ? "L0 unverified" : `L${n} ${level} · verified`;
}
