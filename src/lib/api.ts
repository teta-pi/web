import type {
  AuthToken,
  Block,
  Business,
  EndpointVerifyResult,
  IntentResolution,
  RegistrySearchResult,
  SearchResult,
} from "./types";
import { useAuthStore } from "@/stores/useAuthStore";
import { useProfileStore } from "@/stores/useProfileStore";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

// A 401 always means the session is dead — never let it fail silently behind
// a `.catch(() => {})`. Clears both stores + all three of the claim flow's
// bare localStorage keys (auth_token, entity_id, entity_kind — /claim writes
// all three together on Step 4/success, see claim/page.tsx and profile/page.tsx's
// restore effect), and fires a DOM event so any mounted page (profile,
// settings, …) can drop into a signed-out state instead of continuing to
// render as if the stale token still worked.
//
// Previously this only removed auth_token, leaving entity_id/entity_kind
// behind — profile/page.tsx's mount effect restored businessId from that
// stale entity_id with no token check at all, so once a real token expired
// (401 anywhere on the site), the *next* /profile load would silently fetch
// and render that real entity's data in Edit mode for whoever had the
// browser next, auth-free. Clearing all three here closes it at the source.
function handleUnauthorized() {
  useAuthStore.getState().clearAuth();
  // resetSession(), not just setAuthToken(null) — businessId/companyName/
  // blocks must go too, or the just-invalidated entity's data keeps
  // rendering (via the /profile loading effect, which only checks
  // `businessId`, not the token) for however long it takes the sign-in gate
  // to actually mount.
  useProfileStore.getState().resetSession();
  if (typeof window !== "undefined") {
    localStorage.removeItem("auth_token");
    localStorage.removeItem("entity_id");
    localStorage.removeItem("entity_kind");
    window.dispatchEvent(new Event("teta:unauthorized"));
  }
}

// Thrown by request() for any non-2xx. `.message` is the same string callers
// always got (a string `detail`, or JSON of a structured one), so existing
// `err instanceof Error` handling is unchanged; `.status` + `.detail` let a
// caller branch on a specific code — e.g. /claim's 409 with a structured
// {business_id, slug, claim_url} body, or the opt-out page's 400/403/404.
export class ApiError extends Error {
  status: number;
  detail: unknown;
  constructor(status: number, detail: unknown) {
    super(typeof detail === "string" ? detail : JSON.stringify(detail));
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  token?: string
): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string>),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}/api/v1${path}`, { ...options, headers });
  if (!res.ok) {
    if (res.status === 401) handleUnauthorized();
    const error = await res.json().catch(() => ({ detail: res.statusText }));
    throw new ApiError(res.status, error.detail);
  }
  return res.json();
}

// Auth
export const authApi = {
  login: (email: string, password: string): Promise<AuthToken> =>
    request("/auth/token", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),

  magicLink: (email: string): Promise<{ message: string; dev_token?: string }> =>
    request("/auth/magic-link", {
      method: "POST",
      body: JSON.stringify({ email }),
    }),

  sendEmailCode: (email: string): Promise<{ message: string }> =>
    request("/auth/email-code", {
      method: "POST",
      body: JSON.stringify({ email }),
    }),

  verifyCode: (email: string, code: string): Promise<AuthToken> =>
    request("/auth/verify-code", {
      method: "POST",
      body: JSON.stringify({ email, code }),
    }),

  setPassword: (password: string, token: string): Promise<{ message: string }> =>
    request("/auth/set-password", {
      method: "POST",
      body: JSON.stringify({ password }),
    }, token),

  changeEmail: (newEmail: string, token: string): Promise<{ message: string }> =>
    request("/auth/change-email", {
      method: "POST",
      body: JSON.stringify({ new_email: newEmail }),
    }, token),

  confirmEmailChange: (newEmail: string, code: string, token: string): Promise<{ message: string; email: string }> =>
    request("/auth/confirm-email-change", {
      method: "POST",
      body: JSON.stringify({ new_email: newEmail, code }),
    }, token),

  logoutAll: (token: string): Promise<AuthToken> =>
    request("/auth/logout-all", { method: "POST" }, token),

  deleteAccount: (token: string): Promise<{ status: string }> =>
    request("/auth/delete-account", { method: "POST" }, token),

  personalApiKey: (token: string): Promise<{ api_key: string; note: string }> =>
    request("/auth/personal-api-key", { method: "POST" }, token),

  me: (token: string): Promise<{
    id: string; email: string; full_name: string | null; role: string;
    avatar_url: string | null; has_password: boolean; has_api_key: boolean;
  }> => request("/auth/me", {}, token),

  uploadAvatar: async (file: File, token: string): Promise<{ avatar_url: string }> => {
    const form = new FormData();
    form.append("file", file);
    const res = await fetch(`${API_BASE}/api/v1/auth/avatar`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: form,
    });
    if (!res.ok) {
      if (res.status === 401) handleUnauthorized();
      const err = await res.json().catch(() => ({ detail: res.statusText }));
      throw new Error(typeof err.detail === "string" ? err.detail : "Upload failed");
    }
    return res.json();
  },
};

/** Absolute URL for media paths returned by the API (e.g. /media/local/...). */
export function mediaUrl(path: string | null): string | null {
  if (!path) return null;
  if (path.startsWith("http")) return path;
  return `${API_BASE}/api/v1${path}`;
}

// Claims — /claim IS the waitlist (LandingSpec v2.1 §02)
export const claimApi = {
  // 201 and 409 both return { position } — duplicate email is idempotent
  create: async (
    email: string,
    entityType: "business" | "journalist" | "creator" | "developer" | "other",
    source?: Record<string, string | null>
  ): Promise<{ position: number }> => {
    const res = await fetch(`${API_BASE}/api/v1/claim`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email,
        entity_type: entityType,
        source: source ?? null,
      }),
    });
    if (res.status !== 201 && res.status !== 409) {
      throw new Error(`claim failed: ${res.status}`);
    }
    return res.json();
  },

  stats: (): Promise<{ total: number; pay_ready: number; pay_ready_pct: number }> =>
    request("/claim/stats"),
};

// Back office (admin-gated endpoints)
export const adminApi = {
  stats: (token: string) => request<{
    users: { total: number; today: number; week: number };
    claims: { total: number; pay_ready: number; pay_ready_pct: number };
    entities: { total: number; by_level: Record<string, number> };
    verification_events: number;
  }>("/admin/stats", {}, token),

  users: (token: string, params: { q?: string; offset?: number } = {}) => {
    const qs = new URLSearchParams();
    if (params.q) qs.set("q", params.q);
    if (params.offset) qs.set("offset", String(params.offset));
    return request<{ total: number; results: AdminUser[] }>(`/admin/users?${qs}`, {}, token);
  },

  userDetail: (token: string, id: string) =>
    request<AdminUserDetail>(`/admin/users/${id}`, {}, token),

  claims: (token: string, params: { offset?: number; ops_status?: string } = {}) => {
    const qs = new URLSearchParams();
    if (params.offset) qs.set("offset", String(params.offset));
    if (params.ops_status) qs.set("ops_status", params.ops_status);
    return request<{ total: number; results: AdminClaim[] }>(`/admin/claims?${qs}`, {}, token);
  },

  updateClaimStatus: (token: string, id: string, opsStatus: string) =>
    request<AdminClaim>(`/admin/claims/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ ops_status: opsStatus }),
    }, token),

  exportClaimsCsv: async (token: string, opsStatus?: string) => {
    const qs = new URLSearchParams();
    if (opsStatus) qs.set("ops_status", opsStatus);
    const res = await fetch(`${API_BASE}/api/v1/admin/claims/export?${qs}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) throw new Error(`export failed: ${res.status}`);
    return res.blob();
  },

  entities: (token: string, params: { q?: string; offset?: number } = {}) => {
    const qs = new URLSearchParams();
    if (params.q) qs.set("q", params.q);
    if (params.offset) qs.set("offset", String(params.offset));
    return request<{ total: number; results: AdminEntity[] }>(`/admin/entities?${qs}`, {}, token);
  },

  auditLog: (token: string, params: { offset?: number } = {}) => {
    const qs = new URLSearchParams();
    if (params.offset) qs.set("offset", String(params.offset));
    return request<{ total: number; results: AdminAuditEntry[] }>(`/admin/audit-log?${qs}`, {}, token);
  },

  exportUser: (token: string, id: string) =>
    request<Record<string, unknown>>(`/admin/users/${id}/export`, {}, token),

  anonymizeUser: (token: string, id: string) =>
    request<{ status: string }>(`/admin/users/${id}/anonymize`, { method: "POST" }, token),

  userFlags: (token: string, id: string) =>
    request<{ flags: string[] }>(`/admin/users/${id}/flags`, {}, token),

  validateEntity: (token: string, id: string) =>
    request<{ status: string; matches: number }>(`/admin/entities/${id}/validate`, { method: "POST" }, token),

  analytics: (token: string, days = 14) =>
    request<AdminAnalytics>(`/admin/analytics?days=${days}`, {}, token),

  productMetrics: (token: string, days = 30) =>
    request<AdminProductMetrics>(`/admin/product-metrics?days=${days}`, {}, token),

  healthCheck: (token: string) =>
    request<AdminHealthCheck>("/admin/health-check", {}, token),

  // Block-pack orders (api 1.36). Manual provider: an admin confirms the
  // money arrived off-platform → mark-paid writes ONE ledger grant. Refund is
  // refused (409 with blocks_to_remove) if it would drop the entity below the
  // blocks it already uses. Every action is in admin_audit_log.
  orders: (token: string, status?: OrderStatus) =>
    request<AdminPackOrder[]>(`/admin/orders${status ? `?status=${status}` : ""}`, {}, token),

  markOrderPaid: (token: string, id: string) =>
    request<{ order: PackOrder; allowance: BlockAllowance }>(`/admin/orders/${id}/mark-paid`, { method: "POST" }, token),

  refundOrder: (token: string, id: string) =>
    request<{ order: PackOrder; allowance: BlockAllowance }>(`/admin/orders/${id}/refund`, { method: "POST" }, token),

  cancelOrder: (token: string, id: string) =>
    request<{ order: PackOrder; allowance: BlockAllowance }>(`/admin/orders/${id}/cancel`, { method: "POST" }, token),
};

export type OrderStatus = "pending" | "paid" | "failed" | "cancelled" | "refunded";

export interface BlockPack {
  id: string;
  blocks: number;
  price_cents: number;
  currency: string;
}

export interface BlockAllowance {
  business_id: string;
  included: number;
  purchased: number;
  refunded: number;
  total: number;
  used: number;
  remaining: number;
  packs_url: string;
}

export interface PackOrder {
  id: string;
  business_id: string;
  pack_id: string;
  blocks: number;
  amount_cents: number;
  currency: string;
  status: OrderStatus;
  provider: string;
  created_at: string | null;
  paid_at: string | null;
  refunded_at: string | null;
}

export interface AdminPackOrder extends PackOrder {
  user_id: string;
  provider_ref: string | null;
  business_name: string | null;
  user_email: string | null;
}

export function formatPrice(cents: number, currency: string): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency, minimumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);
}

export interface AdminUser {
  id: string;
  email: string;
  full_name: string | null;
  auth_provider: string;
  role: string;
  is_active: boolean;
  is_agent: boolean;
  created_at: string;
  entities_count: number;
}

export interface AdminUserDetail {
  user: AdminUser & { updated_at: string };
  entities: AdminEntity[];
  verification_events: {
    id: string;
    entity_id: string;
    event_type: string;
    level: number;
    source: string;
    ots_status: string;
    btc_block: number | null;
    created_at: string;
  }[];
}

export interface AdminClaim {
  id: string;
  position: number;
  email: string;
  entity_type: string;
  ready_to_pay: boolean;
  ops_status: string | null;
  ops_status_updated_at: string | null;
  source: Record<string, string | null> | null;
  created_at: string;
}

export interface AdminEntity {
  id: string;
  name: string;
  slug: string;
  entity_type: string;
  segment?: string;
  verification_level: string;
  registry_status: string;
  registry_id: string | null;
  country: string | null;
  owner_email?: string;
  is_published: boolean;
  is_public: boolean;
  t_score?: number;
  p_score?: number;
  created_at: string;
}

export interface AdminAuditEntry {
  id: string;
  actor_email: string;
  action: string;
  target_type: string | null;
  target_id: string | null;
  detail: Record<string, unknown> | null;
  created_at: string;
}

export interface AdminAnalytics {
  available: boolean;
  totals?: {
    last_24h: number | null;
    last_7d: number | null;
    last_30d: number | null;
    all_time: number | null;
  };
  daily?: { day: string; total: number }[];
  top_paths?: { path: string; title: string; total: number }[];
  top_referrers?: { ref: string; total: number }[];
  browsers?: { name: string; total: number }[];
  systems?: { name: string; total: number }[];
  locations?: { location: string; total: number }[];
  sizes?: { bucket: string; total: number }[];
}

export interface AdminHealthCheck {
  checked_at: string;
  api: { ok: boolean; status_code: number | null };
  mcp: { ok: boolean; status_code: number | null };
  stats: { ok: boolean; status_code: number | null };
}

export interface AdminProductMetrics {
  entity_growth: { day: string; total: number }[];
  verification_events_daily: { day: string; total: number }[];
  entities_by_type: Record<string, number>;
  funnel: {
    claims: number;
    signed_up: number;
    created_entity: number;
    verified: number;
  };
  registry_search_health: { available: boolean; note?: string };
}

// Search
export const searchApi = {
  search: (
    q: string,
    level: string = "any",
    country?: string,
    limit = 10
  ): Promise<SearchResult[]> => {
    const params = new URLSearchParams({ q, level, limit: String(limit) });
    if (country) params.set("country", country);
    return request(`/search?${params}`);
  },

  // Registry search (Identify step in onboarding) — calls government registries directly
  searchRegistry: async (
    companyName: string,
    country?: string
  ): Promise<RegistrySearchResult[]> => {
    const params = new URLSearchParams({ q: companyName });
    if (country) params.set("country", country);
    return request<RegistrySearchResult[]>(`/registry/search?${params}`);
  },
};

// Businesses
export const businessApi = {
  create: (
    name: string,
    description?: string,
    country?: string,
    token?: string,
    entityType?: string
  ): Promise<Business> =>
    request("/businesses", { method: "POST", body: JSON.stringify({ name, description, country, entity_type: entityType ?? "business" }) }, token),

  list: (token: string): Promise<Business[]> =>
    request("/businesses", {}, token),

  // Token optional: since api S-17 a private/unpublished entity 404s for
  // anyone but its owner, so the owner's /profile must identify itself.
  get: (id: string, token?: string): Promise<Business> => request(`/businesses/${id}`, {}, token),

  update: (
    id: string,
    data: Partial<Business>,
    token?: string
  ): Promise<Business> =>
    request(`/businesses/${id}`, { method: "PATCH", body: JSON.stringify(data) }, token),

  publish: (id: string, token: string): Promise<Business> =>
    request(`/businesses/${id}/publish`, { method: "POST" }, token),

  agentPreview: (id: string): Promise<unknown> => request(`/businesses/${id}/preview`),

  setPrivacy: (id: string, isPublic: boolean, token: string): Promise<Business> =>
    request(`/businesses/${id}`, { method: "PATCH", body: JSON.stringify({ is_public: isPublic }) }, token),

  setAgentEndpoint: (id: string, endpoint: string, token: string): Promise<Business> =>
    request(`/businesses/${id}`, { method: "PATCH", body: JSON.stringify({ agent_endpoint: endpoint }) }, token),
};

// Endpoint Verification
export const endpointApi = {
  verify: (
    endpointUrl: string,
    entityId?: string
  ): Promise<EndpointVerifyResult> =>
    request("/verify-endpoint", {
      method: "POST",
      body: JSON.stringify({ endpoint_url: endpointUrl, entity_id: entityId }),
    }),
};

// Intent Resolution
export const intentApi = {
  resolve: (
    query: string,
    options?: {
      entity_type?: string;
      verified_only?: boolean;
      has_agent_endpoint?: boolean;
    }
  ): Promise<{ query: string; results: IntentResolution[] }> =>
    request("/resolve-intent", {
      method: "POST",
      body: JSON.stringify({ query, ...options }),
    }),
};

// Media
export const mediaApi = {
  upload: async (
    blockId: string,
    file: File,
    type: string,
    token: string
  ): Promise<{ media_id: string; c2pa_verified: boolean; c2pa_signer: string | null; bitcoin_status: string }> => {
    const form = new FormData();
    form.append("file", file);
    form.append("block_id", blockId);
    form.append("type", type);
    form.append("captured_at", new Date().toISOString());
    const res = await fetch(`${API_BASE}/api/v1/media/upload`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: form,
    });
    if (!res.ok) {
      if (res.status === 401) handleUnauthorized();
      const error = await res.json().catch(() => ({ detail: res.statusText }));
      throw new Error(typeof error.detail === "string" ? error.detail : JSON.stringify(error.detail));
    }
    return res.json();
  },

  verify: (mediaId: string): Promise<unknown> => request(`/media/${mediaId}/verify`),
};

// Blocks
export const blockApi = {
  add: (
    businessId: string,
    title: string,
    description?: string,
    token?: string,
    order?: number
  ): Promise<Block> =>
    request(
      `/businesses/${businessId}/blocks`,
      { method: "POST", body: JSON.stringify({ title, description, order }) },
      token
    ),

  // Public per-block permalink (also used after upload to read back the real
  // MediaOut the server just wrote — mediaApi.upload's own response doesn't
  // carry storage_url/original_hash, see docs/known-issues.md "1.20 backend
  // scoping session").
  get: (blockId: string, token?: string): Promise<Block> =>
    request(`/blocks/${blockId}`, {}, token),

  update: (
    blockId: string,
    data: { title?: string; description?: string; order?: number },
    token?: string
  ): Promise<Block> =>
    request(`/blocks/${blockId}`, { method: "PATCH", body: JSON.stringify(data) }, token),

  delete: (blockId: string, token?: string): Promise<void> =>
    request(`/blocks/${blockId}`, { method: "DELETE" }, token),

  reorder: (blockIds: string[], token?: string): Promise<void> =>
    request("/blocks/reorder", { method: "PATCH", body: JSON.stringify({ block_ids: blockIds }) }, token),

  // Token optional: anonymous callers get public blocks of public entities
  // only (S-8/S-17); the owner passes a token to see everything on /profile.
  list: (businessId: string, token?: string): Promise<Block[]> =>
    request(`/businesses/${businessId}/blocks`, {}, token),
};

// Block packs (api 1.36) — everything is free, 10 blocks included per entity;
// extra blocks come in one-time permanent packs. Orders go through a
// provider-agnostic flow; today the provider is "manual" (an order waits as
// `pending` until an admin confirms payment), so `checkout.redirect_url` is
// null. When Stripe lands (1.31) a non-null redirect_url is where to send the
// buyer — the UI below already follows it if present.
export const packApi = {
  list: (): Promise<BlockPack[]> => request("/packs"),

  allowance: (businessId: string, token: string): Promise<BlockAllowance> =>
    request(`/businesses/${businessId}/allowance`, {}, token),

  order: (
    businessId: string,
    packId: string,
    token: string,
    idempotencyKey?: string
  ): Promise<{ order: PackOrder; checkout: { redirect_url: string | null } | null; allowance: BlockAllowance }> =>
    request(
      `/businesses/${businessId}/orders`,
      { method: "POST", body: JSON.stringify({ pack_id: packId, idempotency_key: idempotencyKey }) },
      token
    ),

  myOrders: (token: string, businessId?: string): Promise<PackOrder[]> =>
    request(`/me/orders${businessId ? `?business_id=${businessId}` : ""}`, {}, token),

  cancel: (orderId: string, token: string): Promise<PackOrder> =>
    request(`/me/orders/${orderId}/cancel`, { method: "POST" }, token),
};

// The 402 body POST /businesses/{id}/blocks returns at the cap (api 1.30 +
// 1.36's remaining/packs_url). Null for any other error.
export interface BlockLimitReached {
  message: string;
  used: number;
  allowance: number;
  remaining: number;
  packs_url?: string;
}

export function blockLimitOf(err: unknown): BlockLimitReached | null {
  if (!(err instanceof ApiError) || err.status !== 402) return null;
  const d = err.detail as Partial<BlockLimitReached> | null;
  if (!d || typeof d !== "object" || typeof d.used !== "number") return null;
  return { message: d.message ?? "Block allowance reached.", used: d.used, allowance: d.allowance ?? d.used, remaining: d.remaining ?? 0, packs_url: d.packs_url };
}

export const devices = {
  generateToken: (token: string): Promise<{ token: string; entity_id: string; entity_name: string; expires_in: number }> =>
    request("/devices/generate-token", { method: "POST" }, token),

  // revoked_at is set once the device's key was killed (api 1.25) — such
  // rows are still listed so the UI can show state honestly.
  list: (token: string): Promise<{ paired: boolean; devices: Array<{ id: string; label: string; registered_at: string; revoked_at: string | null }> }> =>
    request("/devices", {}, token),

  // Owner-side kill switch (api 1.25): erases the device's upload key for
  // good. 404 for a device that isn't yours. Idempotent.
  revoke: (deviceId: string, token: string): Promise<{ device_id: string; revoked_at: string }> =>
    request(`/devices/${deviceId}`, { method: "DELETE" }, token),
};

// Verification methods (verification rework — docs/verification-rework.md §2).
// Appended here because api.ts is append-only. Each method is owner-triggered
// and writes an append-only verification_events row on success. Document upload
// is intentionally absent — it is UI-only ("Coming soon") until the backend
// upload/review flow ships, so there is no client call for it.

// Instructions returned by /verify/domain/start — DNS TXT record + well-known
// file token, same mechanism as the WordPress plugin.
export interface DomainVerifyInstructions {
  domain: string;
  token: string;
  dns_txt: { host: string; value: string };
  file: { url: string; content: string };
  expires_in: number;
}

// Public brand→legal-entity disclosure (from the by-slug/public payload).
export interface PublicLegalEntity {
  id: string;
  name: string;
  slug: string;
  registry_status: string;
}

export const verifyApi = {
  // Official Registry Match — runs in a background task; poll businessApi.get
  // for registry_status ("verified" | "not_found") afterwards.
  registry: (id: string, token: string): Promise<{ message: string }> =>
    request(`/businesses/${id}/verify/registry`, { method: "POST" }, token),

  // Business Email Control — 6-digit code to an address on the brand's domain.
  emailStart: (id: string, email: string, token: string): Promise<{ message: string }> =>
    request(`/businesses/${id}/verify/email/start`, { method: "POST", body: JSON.stringify({ email }) }, token),

  emailConfirm: (id: string, email: string, code: string, token: string): Promise<{ verified: boolean; email: string }> =>
    request(`/businesses/${id}/verify/email/confirm`, { method: "POST", body: JSON.stringify({ email, code }) }, token),

  // Domain Ownership — get DNS TXT / well-known instructions, then check.
  domainStart: (id: string, domain: string, token: string): Promise<DomainVerifyInstructions> =>
    request(`/businesses/${id}/verify/domain/start`, { method: "POST", body: JSON.stringify({ domain }) }, token),

  domainCheck: (id: string, domain: string, token: string): Promise<{ verified: boolean; domain?: string; method?: string }> =>
    request(`/businesses/${id}/verify/domain/check`, { method: "POST", body: JSON.stringify({ domain }) }, token),

  // Brand → verified legal entity link (Google→Alphabet). Publicly disclosed.
  linkLegalEntity: (id: string, legalEntityId: string, token: string): Promise<{ legal_entity_id: string; legal_entity_name: string }> =>
    request(`/businesses/${id}/legal-entity`, { method: "POST", body: JSON.stringify({ legal_entity_id: legalEntityId }) }, token),

  unlinkLegalEntity: (id: string, token: string): Promise<{ legal_entity_id: null }> =>
    request(`/businesses/${id}/legal-entity`, { method: "DELETE" }, token),
};

// Public entity payload by slug (powers /e/[slug]); read here to surface the
// brand→legal-entity link in the owner dashboard, which BusinessOut omits.
export const publicProfileApi = {
  bySlug: (slug: string): Promise<{ legal_entity: PublicLegalEntity | null } & Record<string, unknown>> =>
    request(`/businesses/by-slug/${slug}/public`),
};

// Pre-verified-unclaimed profiles (1.11 bulk import, GTM Phase 2).
//
// Body of the 409 `POST /businesses` returns when the slug already belongs to
// a pre_verified_unclaimed row — the signal to switch /claim from "create"
// to "claim this existing profile".
export interface PreVerifiedConflict {
  message: string;
  business_id: string;
  slug: string;
  claim_url: string;
}

export function preVerifiedConflictOf(err: unknown): PreVerifiedConflict | null {
  if (!(err instanceof ApiError) || err.status !== 409) return null;
  const d = err.detail as Partial<PreVerifiedConflict> | undefined;
  return d && typeof d.business_id === "string" && typeof d.slug === "string"
    ? (d as PreVerifiedConflict)
    : null;
}

export const claimFlowApi = {
  // Same domain_ownership service + instruction shape as verifyApi.domainStart,
  // but gated on claim_status instead of ownership (the row's owner is the
  // system import account). 400 once the row is no longer claimable
  // (already claimed / opted out), 404 if the id is unknown.
  domainStart: (id: string, domain: string, token: string): Promise<DomainVerifyInstructions> =>
    request(`/businesses/${id}/claim/domain/start`, { method: "POST", body: JSON.stringify({ domain }) }, token),

  // On a successful check the backend rewrites owner_id to the caller and
  // sets claim_status=claimed in the same transaction.
  domainCheck: (id: string, domain: string, token: string): Promise<{ verified: boolean; domain?: string; method?: string; claim_status?: string }> =>
    request(`/businesses/${id}/claim/domain/check`, { method: "POST", body: JSON.stringify({ domain }) }, token),

  // Unauthenticated one-click opt-out (guardrail: no form, no login). The id
  // comes from publicProfileApi.bySlug — the backend takes an id, the link in
  // the outreach mail carries a slug. 403 bad token · 400 not eligible (already
  // opted out or claimed) · 404 unknown id.
  optOut: (id: string, token: string): Promise<{ status: string }> =>
    request(`/businesses/${id}/opt-out?token=${encodeURIComponent(token)}`, { method: "POST" }),
};

// 3.29 (6.8 QA #11): public totals for the home page, `GET /stats/public`.
// Counts only what an anonymous caller can already see (the /search rule),
// cached 60 s by the api. Validate with parsePublicStats (lib/publicStats.ts).
export const statsApi = {
  publicCounts: (): Promise<unknown> => request("/stats/public"),
};
