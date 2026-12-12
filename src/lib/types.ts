export type VerificationLevel =
  | "none"
  | "registry"
  | "email"
  | "domain"
  | "partial"
  | "full"
  | "live";
export type EntityType = "business" | "person" | "organization";
// 1.11 bulk pre-verification import — "pre_verified_unclaimed" rows are
// public-data snapshots, not self-reported, until the owner claims them.
export type ClaimStatus =
  | "self_registered"
  | "pre_verified_unclaimed"
  | "claimed"
  | "opted_out";

export interface RegistryData {
  registry: string;
  registration_number: string;
  legal_name: string;
  status: string;
  founded?: string;
  address?: string;
  verified_at: string;
}

export interface MediaItem {
  id: string;
  // Free-form on the server (String(20), no enum) and written by two paths
  // with two different vocabularies — "image"/"video"/"application"/"text"
  // (MIME family, what's produced today) and the spec's legacy "photo".
  // Never compare this literal: normalise through mediaKind() in
  // components/GridOfRecord.tsx. See known-issues §6.8.
  type: string;
  storage_url: string;
  original_hash: string | null;
  // Gated server-side on c2pa_verification_enabled (api docs/security.md
  // S-26) — stays false until real C2PA manifest verification exists, since
  // today's check is a substring match on client-supplied input and proves
  // nothing. Do not render this as a trust claim.
  c2pa_verified: boolean;
  c2pa_signer: string | null;
  // Fact, not a trust claim: this media arrived through a paired device's
  // upload endpoint ("Pi CAM Captures" block). Independent of c2pa_verified.
  device_upload?: boolean;
  // Real trust fact (api 1.29, 3.28): the api verified an ECDSA P-256
  // signature over this capture's hash with the paired Pi CAM's registered
  // key. This, not c2pa_verified, is what the "device" seal shows.
  device_signature_verified?: boolean;
  bitcoin_confirmed: boolean;
  bitcoin_block: number | null;
  uploaded_at: string;
}

export interface Block {
  id: string;
  business_id: string;
  title: string;
  description: string | null;
  order: number;
  is_public: boolean;
  verification_status: string;
  media: MediaItem[];
  created_at: string;
}

export interface Business {
  id: string;
  entity_type: EntityType;
  name: string;
  slug: string;
  description: string | null;
  country: string | null;
  registry_id: string | null;
  // "unverified" is the post-rework default (creation no longer runs a registry
  // call); "not_found" is written when an explicit registry check finds no match.
  registry_status:
    | "unverified"
    | "pending"
    | "verified"
    | "not_found"
    | "failed"
    | "multiple_matches";
  // Optional: BusinessOut does not currently expose the brand→legal link
  // (only the public by-slug payload discloses it). Present here for callers
  // that read the link state from the public payload.
  legal_entity_id?: string | null;
  registry_data: RegistryData | null;
  verification_level: VerificationLevel;
  ai_categories: Record<string, unknown> | null;
  agent_endpoint: string | null;
  agent_endpoint_verified: boolean;
  is_public: boolean;
  is_published: boolean;
  created_at: string;
  updated_at: string;
  blocks?: Block[];
}

export interface SearchResult {
  id: string;
  entity_type: EntityType;
  name: string;
  slug: string;
  description: string | null;
  verification_level: VerificationLevel;
  badges: string[];
  relevance_score: number;
  country: string | null;
  block_count: number;
  registry_id: string | null;
  registry_data: RegistryData | null;
  ai_categories: Record<string, unknown> | null;
  agent_endpoint: string | null;
  agent_endpoint_verified: boolean;
  claim_status: ClaimStatus;
}

export interface User {
  id: string;
  email: string;
  full_name: string | null;
  auth_provider: string;
  is_active: boolean;
  is_agent: boolean;
  created_at: string;
}

export interface AuthToken {
  access_token: string;
  token_type: string;
}

export interface RegistrySearchResult {
  registration_number: string;
  legal_name: string;
  status: string;
  founded?: string;
  address?: string;
  registry: string;
  country: string;
}

export interface EndpointVerifyResult {
  endpoint: string;
  entity_id: string | null;
  is_active: boolean;
  belongs_to_entity: boolean;
  data_consistent: boolean;
  last_checked: string;
  verification_proof: string | null;
}

export interface IntentResolution {
  entity_id: string;
  entity_type: EntityType;
  entity_name: string;
  relevance_score: number;
  verification_level: VerificationLevel;
  agent_endpoint: string | null;
  agent_endpoint_verified: boolean;
  country: string | null;
  registry_id: string | null;
}

export const LEVEL_ACCENT: Record<VerificationLevel, string> = {
  none: "#9991AC",
  registry: "#B8B2C8",
  email: "#3F7FA0",
  domain: "#3FA97C",
  partial: "#E8640C",
  full: "#6B3FA0",
  live: "#6B3FA0",
};

export const LEVEL_LABEL: Record<VerificationLevel, string> = {
  none: "Unverified",
  registry: "Registry Only",
  email: "Email Verified",
  domain: "Domain Verified",
  partial: "Partial",
  full: "Full Verification",
  live: "Live Verified",
};

export const LEVEL_HASH: Record<VerificationLevel, string> = {
  none: "",
  registry: "#registry:attested",
  email: "#email:control · verified",
  domain: "#dns:txt · verified",
  partial: "#btc:ts:confirmed · c2pa:pending",
  full: "#c2pa:verified · btc:ts:confirmed",
  live: "#c2pa:verified · btc:ts:confirmed · live",
};

export const ENTITY_TYPE_LABEL: Record<EntityType, string> = {
  business: "Business",
  person: "Person",
  organization: "Organization",
};

// What the user picks in onboarding. Two top-level choices — business or person —
// and each expands into the sub-kinds below. This is a UI concept only: it maps
// down to the API's three-value EntityType on create (see entityTypeForKind).
export type EntityKind =
  | "business"
  | "organization"
  | "journalist"
  | "actor"
  | "creator"
  | "other";

export const BUSINESS_KINDS: EntityKind[] = ["business", "organization"];
export const PERSON_KINDS: EntityKind[] = ["journalist", "actor", "creator", "other"];

export function isPersonKind(kind: EntityKind | null): boolean {
  return kind !== null && PERSON_KINDS.includes(kind);
}

export function entityTypeForKind(kind: EntityKind | null): EntityType {
  if (kind === null || kind === "business") return "business";
  if (kind === "organization") return "organization";
  return "person";
}

// Kinds are persisted in localStorage across the claim → profile handoff, so old
// values have to keep working: "artist" was renamed to "creator" in task 3.7.
export function normalizeEntityKind(raw: string | null): EntityKind | null {
  if (!raw) return null;
  if (raw === "artist") return "creator";
  const known: EntityKind[] = [...BUSINESS_KINDS, ...PERSON_KINDS];
  return known.includes(raw as EntityKind) ? (raw as EntityKind) : null;
}
