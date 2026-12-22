"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import AppHeader, { APP_HEADER_H } from "@/components/AppHeader";
import {
  GR_INK, GR_BODY, GR_MUTED, GR_PRIMARY, GR_LILAC, GR_ORANGE,
  GR_BORDER, GR_RAISED, GR_MONO_FONT, GR_STRIPE, GR_INKSTRIPE,
  blockMediaLabel, formatTileDate, SealGlyph, mediaKind, type LedgerKind, type SealKind,
} from "@/components/GridOfRecord";
import { mediaUrl } from "@/lib/api";
import {
  countSignals, blockMarksFor, otsUrlsByMediaId, mediaIdsByStorageUrl, shortHash,
  type SignalCounts,
} from "@/lib/proofSignals";
import { trustOrdinal } from "@/lib/trust";
import { publicEntityAddress } from "@/lib/publicUrl";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

// Two accent colors used across the app for these exact trust signals
// (domain/email verification) — same hex values profile.tsx's own method
// cards use, just not part of the shared registry/device/btc GridOfRecord set.
const GR_DOMAIN = "#3FA97C";
const GR_EMAIL = "#3F7FA0";

// Same local pattern as page.tsx / profile/page.tsx / search/page.tsx /
// claim/page.tsx (3.15f, 3.16a) — no shared hook module yet.
function useViewport() {
  const [vw, setVw] = useState(1280);
  useEffect(() => {
    const u = () => setVw(window.innerWidth);
    u();
    window.addEventListener("resize", u);
    return () => window.removeEventListener("resize", u);
  }, []);
  return vw;
}

export interface PublicProfile {
  id: string;
  name: string;
  slug: string;
  entity_type: string;
  description: string | null;
  country: string | null;
  trust_level: string;
  registry: { registry: string | null; status: string; registry_id: string | null };
  // Brand → verified legal entity link, publicly disclosed (not hidden) per
  // docs/verification-rework.md §3.
  legal_entity: { id: string; name: string; slug: string; registry_status: string } | null;
  agent_endpoint: string | null;
  agent_endpoint_verified: boolean;
  // 1.11 bulk pre-verification import — a "pre_verified_unclaimed" row is a
  // public-data snapshot TETA+PI compiled, not a self-report; must be
  // disclosed on the page itself (GTM honesty guardrail, docs/gtm.md
  // Phase 2), not left as an API-only distinction.
  claim_status: "self_registered" | "pre_verified_unclaimed" | "claimed" | "opted_out";
  pre_verified_unclaimed: boolean;
  blocks: {
    title: string;
    description: string | null;
    // media_url is the public payload's own name for storage_url — it was
    // returned all along but went undeclared here, which is half of why no
    // photo ever rendered on this page (known-issues §6.8).
    // c2pa_verified is still in the payload but never rendered (gated, S-26
    // / 3.26). device_signature_verified is the real signature fact (3.28).
    media: {
      type: string; media_url: string | null; content_hash?: string | null;
      device_upload?: boolean; device_signature_verified?: boolean;
      captured_at: string | null; bitcoin_confirmed: boolean; bitcoin_block: number | null;
    }[];
  }[];
  created_at: string;
}

type PublicBlock = PublicProfile["blocks"][number];

const LEVEL_COLORS: Record<string, string> = {
  full: GR_PRIMARY, live: GR_PRIMARY, partial: "#7A68D4", domain: GR_DOMAIN,
  email: GR_EMAIL, registry: GR_MUTED, none: GR_MUTED,
};


function blockKindOf(block: PublicBlock): LedgerKind {
  const media = block.media[0];
  if (!media) return "TEXT";
  return mediaKind(media.type);
}

// media_url -> .ots link, resolved once per page from /proof + /blocks (3.28).
type OtsByMediaUrl = Record<string, string>;

// ===== Attestation bar — registry / device signature / bitcoin, derived from
// this same public payload through countSignals() (lib/proofSignals), the
// one source for every count on this page. 3.28 replaced the c2pa cell:
// c2pa_verified is gated off server-side (S-26, 3.26) and proved nothing,
// while device_signature_verified is a real ECDSA check the api performs
// (1.29). No re-check-timestamp cell here: the public endpoint returns no
// updated_at (see docs/known-issues.md). =====
interface AttestationCellData { kind: SealKind; token: string; detail: string; state: string; verified: boolean }

function AttestationCellView({ cell, mobile: m }: { cell: AttestationCellData; mobile: boolean }) {
  const lineColor = cell.verified ? (cell.kind === "btc" ? GR_ORANGE : GR_PRIMARY) : GR_MUTED;
  if (m) {
    return (
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "11px 16px", borderBottom: "1px solid #F1EDF9" }}>
        <SealGlyph kind={cell.kind} verified={cell.verified} size={11} />
        <span style={{ fontFamily: GR_MONO_FONT, fontSize: 10, color: GR_INK, flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {cell.token}
        </span>
        <span style={{ fontFamily: GR_MONO_FONT, fontSize: 9.5, color: lineColor, flexShrink: 0, paddingLeft: 8 }}>
          {cell.verified ? "✓ " : ""}{cell.state}
        </span>
      </div>
    );
  }
  return (
    <div style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: 12, padding: "15px 20px", borderRight: `1px solid ${GR_BORDER}` }}>
      <SealGlyph kind={cell.kind} verified={cell.verified} />
      <div style={{ minWidth: 0 }}>
        <div style={{ fontFamily: GR_MONO_FONT, fontSize: 11.5, color: GR_INK, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
          {cell.token}
        </div>
        <div style={{ fontFamily: GR_MONO_FONT, fontSize: 9.5, color: GR_MUTED, marginTop: 4, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
          {cell.detail}
        </div>
      </div>
      <span style={{ fontFamily: GR_MONO_FONT, fontSize: 10, color: lineColor, marginLeft: "auto", flexShrink: 0, paddingLeft: 8 }}>
        {cell.verified ? "✓ " : ""}{cell.state}
      </span>
    </div>
  );
}

function AttestationBar({ profile, counts, mobile: m }: { profile: PublicProfile; counts: SignalCounts; mobile: boolean }) {
  // No person/business distinction here (unlike /profile's owner-only
  // AttestationBar) — this public payload's `registry` field is whatever the
  // backend actually found for this entity, business or person alike (e.g. a
  // person-kind entity can carry real registry_data), so it's shown exactly
  // as returned, same as the original page did.
  const registryCell: AttestationCellData = profile.registry.status === "verified"
    ? { kind: "registry", token: "registry:attested", detail: `${profile.registry.registry ?? ""} ${profile.registry.registry_id ?? ""}`.trim() || "verified", state: "attested", verified: true }
    : profile.registry.status === "not_found"
    ? { kind: "registry", token: "registry:not_found", detail: "no match in connected registries", state: "not found", verified: false }
    : profile.registry.status === "pending"
    ? { kind: "registry", token: "registry:pending", detail: "check in progress", state: "pending", verified: false }
    : { kind: "registry", token: "registry:unverified", detail: "not yet checked", state: "unverified", verified: false };

  const signed = counts.deviceSigned;
  const deviceCell: AttestationCellData = {
    kind: "device", token: signed > 0 ? "device:signed" : "device:unsigned",
    detail: counts.media > 0 ? `${signed} of ${counts.media} media device-signed` : "no media yet",
    state: signed > 0 ? "verified" : "none", verified: signed > 0,
  };

  const anchored = counts.anchored;
  const latestBtc = profile.blocks
    .flatMap((b) => b.media)
    .reduce<number | null>((max, mm) => (mm.bitcoin_confirmed && mm.bitcoin_block && (max === null || mm.bitcoin_block > max) ? mm.bitcoin_block : max), null);
  const btcCell: AttestationCellData = {
    kind: "btc", token: anchored > 0 ? "btc:ts:confirmed" : "btc:ts:unconfirmed",
    detail: anchored > 0
      ? `${anchored} of ${counts.media} media anchored` + (latestBtc ? ` · latest #${latestBtc.toLocaleString()}` : "")
      : counts.media > 0 ? "awaiting confirmation" : "no media yet",
    state: anchored > 0 ? "confirmed" : "unconfirmed", verified: anchored > 0,
  };

  return (
    <div style={{ display: "flex", flexDirection: m ? "column" : "row", borderBottom: `1px solid ${GR_BORDER}`, background: GR_RAISED }}>
      {[registryCell, deviceCell, btcCell].map((c) => (
        <AttestationCellView key={c.kind} cell={c} mobile={m} />
      ))}
    </div>
  );
}

// ===== Pre-verified-unclaimed disclosure (1.11, GTM honesty guardrail) —
// deliberately NOT styled like the registry/device/btc seals above: this flag
// means less certainty (a public-data snapshot, no owner confirmation yet),
// not more, so it borrows the dashed-border "not attested" convention
// /search already uses for L0 rows instead of any seal color. Placed right
// under AttestationBar so a visitor can't miss it before reading the rest
// of the (real, attested) page content. =====
function PreVerifiedBanner({ profile, mobile: m }: { profile: PublicProfile; mobile: boolean }) {
  if (!profile.pre_verified_unclaimed) return null;

  return (
    <div
      style={{
        display: "flex", flexDirection: m ? "column" : "row", alignItems: m ? "flex-start" : "center",
        flexWrap: "wrap", gap: m ? 10 : 16, borderBottom: `1px solid ${GR_BORDER}`, background: GR_RAISED,
        padding: m ? "13px 16px" : "14px 34px",
      }}
    >
      <span style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
        <span style={{ width: 10, height: 10, border: `1.5px dashed ${GR_MUTED}`, flexShrink: 0 }} />
        <span style={{ fontFamily: GR_MONO_FONT, fontSize: 11, fontWeight: 700, letterSpacing: "0.8px", textTransform: "uppercase", color: GR_MUTED }}>
          Pre-verified · Unclaimed
        </span>
      </span>
      <span style={{ fontSize: 13, color: GR_BODY, lineHeight: 1.5, ...(m ? { width: "100%" } : { flex: "1 1 280px" }) }}>
        Public data snapshot compiled by TETA+PI — not self-reported, and not yet confirmed by an owner.
      </span>
      {/* 3.24: real entry into the claim flow — /claim prefills name/kind
          from this same public payload and drops into its domain-ownership
          step (the one the 409 on POST /businesses also leads to), so both
          entry points share one screen. */}
      <Link
        href={`/claim?claim=${encodeURIComponent(profile.slug)}`}
        style={{
          fontFamily: GR_MONO_FONT, fontSize: 11.5, fontWeight: 600, color: GR_PRIMARY,
          border: `1px solid ${GR_LILAC}`, padding: "7px 14px", flexShrink: 0, whiteSpace: "nowrap", textDecoration: "none",
        }}
      >
        Is this you? Claim this profile
      </Link>
      <div style={{ width: "100%", fontFamily: GR_MONO_FONT, fontSize: 10.5, color: GR_MUTED, lineHeight: 1.5 }}>
        Claiming = proving control of {profile.name}&rsquo;s domain (DNS TXT or a well-known file). Takes a minute; moves this profile to &ldquo;claimed&rdquo; under your account.
      </div>
    </div>
  );
}

// ===== Identity — avatar tile + name/slug/country + description, same
// layout as /profile's Visitor mode, minus the Edit/Agent mode switch and
// save controls (there's no editing surface on a public page). =====
function EntityIdentity({ profile, mobile: m }: { profile: PublicProfile; mobile: boolean }) {
  return (
    <div style={{ display: "flex", flexDirection: m ? "column" : "row", alignItems: m ? "stretch" : "flex-start", gap: m ? 14 : 28, padding: m ? "18px 16px 14px" : "32px 34px 24px" }}>
      <div style={{ display: "flex", gap: 14, alignItems: "flex-start" }}>
        <div
          style={{
            width: m ? 60 : 104, height: m ? 60 : 104, flexShrink: 0,
            border: `1px solid ${GR_BORDER}`, background: GR_STRIPE,
            display: "flex", alignItems: "flex-end", justifyContent: "center", paddingBottom: m ? 6 : 9,
          }}
        >
          <span style={{ fontFamily: GR_MONO_FONT, fontSize: m ? 8 : 9.5, color: GR_MUTED, letterSpacing: "0.4px" }}>avatar</span>
        </div>
        {m && (
          <div style={{ flex: 1, minWidth: 0 }}>
            <h1 style={{ fontSize: 20, fontWeight: 700, letterSpacing: "-0.5px", margin: 0, lineHeight: 1.1, color: GR_INK }}>{profile.name}</h1>
            <div style={{ fontFamily: GR_MONO_FONT, fontSize: 10.5, color: GR_PRIMARY, marginTop: 7 }}>
              {publicEntityAddress(profile.slug)} · trust {trustOrdinal(profile.trust_level)}
            </div>
          </div>
        )}
      </div>

      <div style={{ flex: m ? undefined : "1 1 260px", minWidth: 0 }}>
        {!m && (
          <div style={{ display: "flex", alignItems: "baseline", gap: 12, flexWrap: "wrap" }}>
            <h1 style={{ fontSize: 34, fontWeight: 700, letterSpacing: "-1.1px", margin: 0, lineHeight: 1.1, color: GR_INK }}>{profile.name}</h1>
            <span style={{ fontFamily: GR_MONO_FONT, fontSize: 11.5, color: GR_PRIMARY, border: `1px solid ${GR_LILAC}`, padding: "3px 8px" }}>
              {publicEntityAddress(profile.slug)}
            </span>
            {profile.country && (
              <span style={{ fontFamily: GR_MONO_FONT, fontSize: 11, color: GR_BODY, border: `1px solid ${GR_BORDER}`, padding: "3px 8px" }}>
                {profile.country}
              </span>
            )}
          </div>
        )}
        <div style={{ fontFamily: GR_MONO_FONT, fontSize: 10.5, letterSpacing: "0.6px", textTransform: "uppercase", color: GR_MUTED, marginTop: m ? 0 : 8 }}>
          {profile.entity_type}{m && profile.country ? ` · ${profile.country}` : ""}
        </div>
        <p style={{ fontSize: 15.5, color: profile.description ? GR_BODY : GR_MUTED, lineHeight: 1.55, margin: "13px 0 0", maxWidth: 640 }}>
          {profile.description || "No description yet."}
        </p>
      </div>

      <span
        style={{
          fontSize: 12, fontWeight: 700, letterSpacing: 0.5, textTransform: "uppercase",
          color: "#fff", background: LEVEL_COLORS[profile.trust_level] ?? GR_MUTED,
          padding: "6px 14px", flexShrink: 0, alignSelf: m ? "flex-start" : undefined,
        }}
      >
        {profile.trust_level === "none" ? "Unverified" : `${profile.trust_level} · verified`}
      </span>
    </div>
  );
}

// ===== Trust chips — email/domain/mcp signals that don't have their own
// attestation-bar cell (registry/device/btc do). =====
function TrustChips({ profile, mobile: m }: { profile: PublicProfile; mobile: boolean }) {
  const chips: { key: string; label: string; color: string }[] = [];
  if (profile.trust_level === "email") chips.push({ key: "email", label: "email:control · verified", color: GR_EMAIL });
  if (profile.trust_level === "domain") chips.push({ key: "domain", label: "dns:txt · verified", color: GR_DOMAIN });
  if (profile.agent_endpoint) {
    chips.push({
      key: "mcp",
      label: `mcp:${profile.agent_endpoint_verified ? "reachable" : "declared"}`,
      color: profile.agent_endpoint_verified ? GR_DOMAIN : GR_MUTED,
    });
  }
  if (chips.length === 0) return null;
  return (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", padding: m ? "0 16px 16px" : "0 34px 20px" }}>
      {chips.map((c) => (
        <span key={c.key} style={{ fontFamily: GR_MONO_FONT, fontSize: 11, color: c.color, border: `1px solid ${GR_BORDER}`, padding: "5px 11px" }}>
          {c.label}
        </span>
      ))}
    </div>
  );
}

// ===== Facts strip — same shape as /profile's Visitor mode, sourced entirely
// from this payload; "agent lookups / 30d" has no backend source on the
// public endpoint either (see docs/known-issues.md), so "blocks on record"
// (real data) fills that slot instead of a fabricated stat. 3.28: the old
// "signed blocks" stat really counted BTC-confirmed blocks and sat next to
// "0 of N signed" in the bar; both numbers now come from countSignals()
// and say what they count. =====
function FactsStrip({ profile, counts, mobile: m }: { profile: PublicProfile; counts: SignalCounts; mobile: boolean }) {
  const stats = [
    { k: "device-signed", v: `${counts.deviceSigned}/${counts.media}` },
    { k: "btc-anchored", v: `${counts.anchored}/${counts.media}` },
    { k: "trust level", v: `L${trustOrdinal(profile.trust_level)}` },
    { k: "blocks on record", v: String(counts.blocks) },
  ];
  return (
    <div style={{ display: "flex", flexWrap: m ? "wrap" : "nowrap", borderTop: `1px solid ${GR_BORDER}`, borderBottom: `1px solid ${GR_BORDER}` }}>
      {stats.map((s, i) => (
        <div
          key={s.k}
          style={{ flex: m ? "1 1 50%" : 1, minWidth: 0, padding: "16px 34px 17px", borderRight: i < stats.length - 1 ? `1px solid ${GR_BORDER}` : "none" }}
        >
          <div style={{ fontSize: 21, fontWeight: 700, letterSpacing: "-0.6px", lineHeight: 1, color: GR_INK }}>{s.v}</div>
          <div style={{ fontFamily: GR_MONO_FONT, fontSize: 10, letterSpacing: "1.2px", textTransform: "uppercase", color: GR_MUTED, marginTop: 7 }}>{s.k}</div>
        </div>
      ))}
    </div>
  );
}

// ===== Square ledger — same visual language as /profile's StatementTile
// (square borders, mono labels, stripe media placeholder), simplified to what
// the public payload actually carries: no per-block id/hash/storage_url, so
// tiles aren't clickable (nothing was clickable here before either) and
// there's no detail modal to open. Not forced to aspect-ratio 1 like the
// owner's ledger — descriptions here have no hover/modal to expand into, so
// tile height flexes to fit the real text instead of clipping it. =====
// ===== Per-media proof rows (3.28) — one mono line per media row under the
// tile: hash, the device-signature seal when the api verified one, the BTC
// block, and the .ots download the api emitted for it (never built here). =====
function MediaProofRows({ block, ots }: { block: PublicBlock; ots: OtsByMediaUrl }) {
  if (block.media.length === 0) return null;
  return (
    <div style={{ borderTop: "1px solid #F1EDF9" }}>
      {block.media.map((mm, i) => {
        const signed = mm.device_signature_verified === true;
        const otsUrl = mm.media_url ? ots[mm.media_url] : undefined;
        return (
          <div
            key={i}
            style={{
              display: "flex", alignItems: "center", flexWrap: "wrap", gap: "4px 10px", padding: "7px 13px",
              borderTop: i > 0 ? "1px solid #F6F3FB" : "none", fontFamily: GR_MONO_FONT, fontSize: 10, color: GR_MUTED,
            }}
          >
            <span style={{ color: GR_BODY }}>{shortHash(mm.content_hash)}</span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 5, color: signed ? GR_PRIMARY : GR_MUTED }}>
              <SealGlyph kind="device" verified={signed} size={7} />
              {signed ? "device-signed" : mm.device_upload ? "device upload · no signature" : "not device-signed"}
            </span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 5, color: mm.bitcoin_confirmed ? GR_ORANGE : GR_MUTED }}>
              <SealGlyph kind="btc" verified={mm.bitcoin_confirmed} size={6} />
              {mm.bitcoin_confirmed ? `btc #${mm.bitcoin_block?.toLocaleString() ?? "?"}` : "btc pending"}
            </span>
            {otsUrl && (
              <a href={otsUrl} download rel="noopener" style={{ marginLeft: "auto", color: GR_PRIMARY, textDecoration: "none", fontWeight: 600 }}>
                .ots proof ↓
              </a>
            )}
          </div>
        );
      })}
    </div>
  );
}

function StatementTilePublic({ block, index, ots, mobile: m }: { block: PublicBlock; index: number; ots: OtsByMediaUrl; mobile: boolean }) {
  const [imgError, setImgError] = useState(false);
  const kind = blockKindOf(block);
  const marks = blockMarksFor(block);
  const dark = kind === "VIDEO";
  const dateLabel = formatTileDate(block.media[0]?.captured_at ?? null);
  const btcBlock = block.media.find((mm) => mm.bitcoin_block)?.bitcoin_block ?? null;
  // Same rule as the owner's ledger tile and the block modal: a photo shows
  // the real signed upload when it resolves, video keeps the ink-stripe
  // treatment, everything else keeps the stripe placeholder.
  const resolvedUrl = mediaUrl(block.media[0]?.media_url ?? null);
  const showRealImage = kind === "PHOTO" && !!resolvedUrl && !imgError;

  return (
    <div style={{ border: `1px solid ${GR_BORDER}`, background: "#fff", display: "flex", flexDirection: "column", overflow: "hidden" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "11px 13px", borderBottom: "1px solid #F1EDF9" }}>
        <span style={{ fontFamily: GR_MONO_FONT, fontSize: 10.5, color: GR_MUTED, letterSpacing: "0.6px" }}>
          {String(index + 1).padStart(2, "0")} · {kind}
        </span>
        <span style={{ display: "flex", gap: 4 }}>
          {marks.map((mk) => <SealGlyph key={mk} kind={mk} verified size={8} />)}
        </span>
      </div>
      <div
        style={{
          padding: showRealImage ? 0 : "16px 13px", height: showRealImage ? (m ? 150 : 190) : undefined,
          minHeight: m ? 56 : 72, background: dark ? GR_INKSTRIPE : GR_STRIPE,
          display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden",
        }}
      >
        {showRealImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={resolvedUrl!}
            alt=""
            onError={() => setImgError(true)}
            style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
          />
        ) : (
          <span style={{ fontFamily: GR_MONO_FONT, fontSize: 10, color: dark ? GR_LILAC : GR_MUTED, letterSpacing: "0.6px" }}>
            {blockMediaLabel(kind)}
          </span>
        )}
      </div>
      <div style={{ padding: "12px 13px 13px", borderTop: "1px solid #F1EDF9" }}>
        <div style={{ fontSize: 14, fontWeight: 600, lineHeight: 1.3, letterSpacing: "-0.2px", color: GR_INK }}>
          {block.title || "Untitled block"}
        </div>
        {block.description && (
          <div style={{ fontSize: 12.5, color: GR_BODY, lineHeight: 1.5, marginTop: 6 }}>{block.description}</div>
        )}
        <div style={{ fontFamily: GR_MONO_FONT, fontSize: 10, color: GR_MUTED, marginTop: 8 }}>
          {dateLabel}{btcBlock ? ` · BTC #${btcBlock.toLocaleString()}` : ""}
          {block.media.length > 1 ? ` · ${block.media.length} media` : ""}
        </div>
      </div>
      <MediaProofRows block={block} ots={ots} />
    </div>
  );
}

function StatementLedgerPublic({ profile, ots, mobile: m }: { profile: PublicProfile; ots: OtsByMediaUrl; mobile: boolean }) {
  if (profile.blocks.length === 0) {
    return (
      <div style={{ padding: "40px 34px", textAlign: "center", color: GR_MUTED, fontSize: 13.5 }}>
        No public blocks yet.
      </div>
    );
  }
  return (
    <div style={{ display: "grid", gridTemplateColumns: m ? "1fr" : "repeat(2,1fr)", gap: 10, padding: m ? "0 16px 18px" : "0 34px 34px" }}>
      {profile.blocks.map((b, i) => (
        <StatementTilePublic key={i} block={b} index={i} ots={ots} mobile={m} />
      ))}
    </div>
  );
}

// ===== Trust footer — the informational half of /profile Visitor mode's
// region 7 (the trust sentence), plus the original page's agent footer note.
// No CTA buttons here: Visitor mode's "Contact"/"Verify all blocks" buttons
// either open the block detail modal (doesn't exist on this payload) or are
// already-documented stubs with no real channel — neither belongs on a
// public page real visitors and agents rely on. =====
// 3.28: the old "Nothing on X's page is self-reported" line was not true —
// titles and descriptions are the owner's words, and not every media row is
// anchored or signed. The sentence now says what is checkable, with the
// same counts as the bar above.
function TrustFooter({ profile, counts, mobile: m }: { profile: PublicProfile; counts: SignalCounts; mobile: boolean }) {
  return (
    <div style={{ borderTop: `1px solid ${GR_BORDER}`, background: GR_RAISED, padding: m ? "20px 16px 22px" : "22px 34px 24px" }}>
      <div style={{ fontSize: 14.5, color: GR_BODY, lineHeight: 1.55, maxWidth: 620 }}>
        Titles and descriptions are written by {profile.name}. The media is what you can check:{" "}
        {counts.media === 0
          ? "there is none on record yet."
          : `${counts.anchored} of ${counts.media} media ${counts.anchored === 1 ? "is" : "are"} anchored in Bitcoin (download a .ots file and check it with the OpenTimestamps client), and ${counts.deviceSigned} ${counts.deviceSigned === 1 ? "carries" : "carry"} a signature from a paired Pi CAM that TETA+PI verified.`}
      </div>
      <div style={{ fontFamily: GR_MONO_FONT, fontSize: 11, color: GR_MUTED, marginTop: 14, letterSpacing: "0.3px" }}>
        Verifiable by AI agents via MCP · mcp.tetapi.dev · teta_verify_entity
      </div>
    </div>
  );
}

// initialProfile: read server-side by page.tsx (3.29). When it is there the
// browser doesn't fetch the profile again; when the server read failed
// (timeout, 5xx) it is null and this page fetches as it always did.
export default function PublicEntityPage({ initialProfile = null }: { initialProfile?: PublicProfile | null }) {
  const vw = useViewport();
  const m = vw < 640;
  const params = useParams<{ slug: string }>();
  const [profile, setProfile] = useState<PublicProfile | null>(initialProfile);
  const [notFound, setNotFound] = useState(false);
  const [ots, setOts] = useState<OtsByMediaUrl>({});

  useEffect(() => {
    if (!params?.slug || initialProfile) return;
    fetch(`${API_BASE}/api/v1/businesses/by-slug/${encodeURIComponent(params.slug)}/public`)
      .then((r) => { if (!r.ok) throw new Error(); return r.json(); })
      .then(setProfile)
      .catch(() => setNotFound(true));
  }, [params?.slug, initialProfile]);

  // .ots links (3.28). The public payload has no media ids, so join two more
  // public reads: /blocks gives storage_url -> media id, /proof gives media
  // id -> ots_proof_url (only for rows the caller may fetch, 1.34c). Either
  // failing just leaves the links off; the seals don't depend on them.
  useEffect(() => {
    if (!profile?.id) return;
    const id = encodeURIComponent(profile.id);
    const get = (path: string) => fetch(`${API_BASE}/api/v1${path}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    Promise.all([get(`/businesses/${id}/blocks`), get(`/businesses/${id}/proof`)]).then(([blocks, proof]) => {
      const idByUrl = mediaIdsByStorageUrl(Array.isArray(blocks) ? blocks : null);
      const urlById = otsUrlsByMediaId(proof, API_BASE);
      const out: OtsByMediaUrl = {};
      for (const [storageUrl, mediaId] of Object.entries(idByUrl)) {
        if (urlById[mediaId]) out[storageUrl] = urlById[mediaId];
      }
      setOts(out);
    });
  }, [profile?.id]);

  const counts = profile ? countSignals(profile.blocks) : null;

  return (
    <div style={{ minHeight: "100vh", background: "linear-gradient(180deg,#EEF2FC 0%,#FBFAF4 50%,#EDF1FB 100%)", color: GR_INK, fontFamily: "'Manrope','Trebuchet MS','Segoe UI',sans-serif", position: "relative" }}>
      <AppHeader />

      <div style={{ maxWidth: 880, margin: "0 auto", padding: m ? `${APP_HEADER_H + 24}px 16px 80px` : `${APP_HEADER_H + 32}px 24px 80px` }}>
        {notFound && (
          <div style={{ background: "#fff", border: `1px solid ${GR_BORDER}`, padding: "48px 40px", textAlign: "center" }}>
            <div style={{ fontSize: 22, fontWeight: 700, color: GR_INK, marginBottom: 8 }}>Entity not found</div>
            <div style={{ fontSize: 14.5, color: GR_MUTED }}>This page doesn&apos;t exist or isn&apos;t public.</div>
            <Link href="/" style={{ display: "inline-block", marginTop: 20, fontSize: 14, fontWeight: 600, color: GR_PRIMARY, textDecoration: "none" }}>← Search entities</Link>
          </div>
        )}

        {!profile && !notFound && (
          <div style={{ textAlign: "center", color: GR_MUTED, fontSize: 14, paddingTop: 60 }}>Loading…</div>
        )}

        {profile && counts && (
          <div style={{ background: "#fff", border: `1px solid ${GR_BORDER}` }}>
            <AttestationBar profile={profile} counts={counts} mobile={m} />
            <PreVerifiedBanner profile={profile} mobile={m} />
            <EntityIdentity profile={profile} mobile={m} />
            <TrustChips profile={profile} mobile={m} />

            {profile.legal_entity && (
              <div style={{ padding: m ? "14px 16px" : "16px 34px", borderTop: `1px solid ${GR_BORDER}`, fontSize: 13.5, color: GR_BODY }}>
                Legal entity:{" "}
                <Link href={`/e/${profile.legal_entity.slug}`} style={{ color: GR_PRIMARY, fontWeight: 600, textDecoration: "none" }}>
                  {profile.legal_entity.name}
                </Link>
                {profile.legal_entity.registry_status === "verified" && (
                  <span style={{ fontFamily: GR_MONO_FONT, fontSize: 11, color: GR_MUTED, marginLeft: 8 }}>registry-verified</span>
                )}
              </div>
            )}

            <FactsStrip profile={profile} counts={counts} mobile={m} />

            <div style={{ padding: m ? "18px 16px 12px" : "22px 34px 15px", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
              <span style={{ fontFamily: GR_MONO_FONT, fontSize: 11, letterSpacing: "1.6px", textTransform: "uppercase", color: GR_PRIMARY }}>
                Statements
              </span>
              <span style={{ fontFamily: GR_MONO_FONT, fontSize: 10.5, color: GR_MUTED }}>{profile.blocks.length} on record</span>
            </div>
            <StatementLedgerPublic profile={profile} ots={ots} mobile={m} />

            <TrustFooter profile={profile} counts={counts} mobile={m} />
          </div>
        )}
      </div>
    </div>
  );
}
