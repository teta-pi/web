"use client";

// /profile/packs?entity=<id> — block packs for one entity (1.36).
//
// Model (owner): everything is free, 10 blocks are included with every
// entity, and extra blocks come in one-time, permanent packs. This page shows
// the entity's meter (used / total), the three packs from GET /packs, and the
// owner's order history for this entity. Ordering goes through the
// provider-agnostic api flow; today's provider is "manual", so an order is
// saved as `pending` (no charge) until payment is confirmed. When a hosted
// checkout exists (Stripe, 1.31) the api returns checkout.redirect_url and we
// follow it — no change needed here.
//
// The 402 in /profile's add-block flow and the BlockMeter link here.

import { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import AppHeader from "@/components/AppHeader";
import { useAuthStore } from "@/stores/useAuthStore";
import { packApi, businessApi, formatPrice, ApiError } from "@/lib/api";
import type { BlockAllowance, BlockPack, PackOrder, OrderStatus } from "@/lib/api";
import {
  GR_INK, GR_BODY, GR_MUTED, GR_PRIMARY, GR_TINT, GR_LILAC, GR_ORANGE,
  GR_BORDER, GR_RAISED, GR_MONO_FONT, GR_STRIPE,
} from "@/components/GridOfRecord";

const card: React.CSSProperties = { background: "#fff", border: `1px solid ${GR_BORDER}` };
const label: React.CSSProperties = {
  fontFamily: GR_MONO_FONT, fontSize: 11, letterSpacing: 1, textTransform: "uppercase", color: GR_MUTED,
};

const STATUS_COPY: Record<OrderStatus, { text: string; color: string }> = {
  pending: { text: "PENDING PAYMENT", color: GR_ORANGE },
  paid: { text: "PAID · ADDED", color: GR_PRIMARY },
  failed: { text: "FAILED", color: GR_MUTED },
  cancelled: { text: "CANCELLED", color: GR_MUTED },
  refunded: { text: "REFUNDED", color: GR_MUTED },
};

export default function PacksPage() {
  return (
    <Suspense fallback={null}>
      <PacksInner />
    </Suspense>
  );
}

function newIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return `web-${crypto.randomUUID()}`;
  return `web-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function PacksInner() {
  const router = useRouter();
  const params = useSearchParams();
  const sharedToken = useAuthStore((s) => s.token);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const token = sharedToken ?? (mounted ? localStorage.getItem("auth_token") : null);
  const entityId = params.get("entity") ?? (mounted ? localStorage.getItem("entity_id") : null);

  const [entityName, setEntityName] = useState<string>("");
  const [packs, setPacks] = useState<BlockPack[] | null>(null);
  const [allowance, setAllowance] = useState<BlockAllowance | null>(null);
  const [orders, setOrders] = useState<PackOrder[]>([]);
  const [busyPack, setBusyPack] = useState<string | null>(null);
  const [busyCancel, setBusyCancel] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [error, setError] = useState<string>("");

  useEffect(() => {
    if (mounted && !token) router.replace("/claim");
  }, [mounted, token, router]);

  const load = useCallback(async () => {
    if (!token || !entityId) return;
    setError("");
    try {
      const [p, a, o, b] = await Promise.all([
        packApi.list(),
        packApi.allowance(entityId, token),
        packApi.myOrders(token, entityId),
        businessApi.get(entityId, token).catch(() => null),
      ]);
      setPacks(p);
      setAllowance(a);
      setOrders(o);
      if (b) setEntityName(b.name);
    } catch (err) {
      if (err instanceof ApiError && (err.status === 403 || err.status === 404)) {
        setError("This entity isn't yours, or it doesn't exist.");
      } else {
        setError(err instanceof Error ? err.message : "Could not load packs.");
      }
    }
  }, [token, entityId]);

  useEffect(() => { load(); }, [load]);

  const order = async (pack: BlockPack) => {
    if (!token || !entityId) return;
    setBusyPack(pack.id);
    setNotice(null);
    try {
      const r = await packApi.order(entityId, pack.id, token, newIdempotencyKey());
      if (r.checkout?.redirect_url) {
        window.location.assign(r.checkout.redirect_url);
        return;
      }
      setNotice({
        ok: true,
        text: `Order saved: +${pack.blocks} blocks, ${formatPrice(pack.price_cents, pack.currency)}. Online payment opens soon — nothing has been charged. The blocks are added to this entity, permanently, as soon as the payment is confirmed.`,
      });
      await load();
    } catch (err) {
      setNotice({ ok: false, text: err instanceof Error ? err.message : "Could not create the order." });
    } finally {
      setBusyPack(null);
    }
  };

  const cancel = async (o: PackOrder) => {
    if (!token) return;
    setBusyCancel(o.id);
    try {
      await packApi.cancel(o.id, token);
      await load();
    } catch (err) {
      setNotice({ ok: false, text: err instanceof Error ? err.message : "Could not cancel the order." });
    } finally {
      setBusyCancel(null);
    }
  };

  if (!mounted || !token) return null;

  const pct = allowance && allowance.total > 0 ? Math.min(100, Math.round((allowance.used / allowance.total) * 100)) : 0;
  const full = allowance ? allowance.remaining <= 0 : false;
  const pending = orders.filter((o) => o.status === "pending");

  return (
    <div style={{ minHeight: "100vh", background: "linear-gradient(180deg,#EEF2FC 0%,#FBFAF4 50%,#EDF1FB 100%)", color: GR_INK, fontFamily: "'Manrope','Trebuchet MS','Segoe UI',sans-serif", position: "relative" }}>
      <AppHeader />

      <div style={{ maxWidth: 880, margin: "0 auto", padding: "110px 24px 80px" }}>
        <a href="/profile" style={{ fontFamily: GR_MONO_FONT, fontSize: 11, color: GR_PRIMARY, textDecoration: "none", letterSpacing: "0.6px" }}>
          ← BACK TO PROFILE
        </a>
        <h1 style={{ fontSize: 32, fontWeight: 700, letterSpacing: "-0.8px", margin: "14px 0 6px" }}>Blocks</h1>
        <p style={{ fontSize: 14.5, color: GR_BODY, margin: "0 0 28px", maxWidth: 620 }}>
          Everything on TETA+PI is free. Every entity includes {allowance?.included ?? 10} blocks. If you need more,
          add a pack: you pay once, and the blocks stay with the entity for good. No subscription, nothing expires.
        </p>

        {!entityId && (
          <div style={{ ...card, padding: "22px 26px", color: GR_BODY, fontSize: 14 }}>
            No entity selected. Open this page from your profile.
          </div>
        )}
        {error && (
          <div style={{ ...card, padding: "22px 26px", color: GR_ORANGE, fontSize: 14 }}>{error}</div>
        )}

        {allowance && (
          <div style={{ ...card, padding: "22px 26px", marginBottom: 16 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, flexWrap: "wrap" }}>
              <div style={label}>{entityName ? `${entityName} · allowance` : "Allowance"}</div>
              <div style={{ fontFamily: GR_MONO_FONT, fontSize: 12, color: full ? GR_ORANGE : GR_BODY }}>
                {allowance.remaining} remaining
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "baseline", gap: 10, margin: "12px 0 10px" }}>
              <span style={{ fontSize: 36, fontWeight: 700, letterSpacing: "-1px" }}>{allowance.used}</span>
              <span style={{ fontSize: 18, color: GR_MUTED }}>/ {allowance.total} blocks used</span>
            </div>
            <div aria-hidden style={{ height: 8, background: GR_TINT, position: "relative" }}>
              <div style={{ position: "absolute", inset: 0, width: `${pct}%`, background: full ? GR_ORANGE : GR_PRIMARY }} />
            </div>
            <div style={{ display: "flex", gap: 18, marginTop: 12, flexWrap: "wrap", fontFamily: GR_MONO_FONT, fontSize: 11, color: GR_MUTED }}>
              <span>{allowance.included} included</span>
              <span>+{allowance.purchased} from packs</span>
              {allowance.refunded > 0 && <span>−{allowance.refunded} refunded</span>}
            </div>
          </div>
        )}

        {notice && (
          <div style={{ ...card, padding: "16px 22px", marginBottom: 16, borderColor: notice.ok ? GR_LILAC : GR_ORANGE, background: notice.ok ? GR_TINT : "#fff", fontSize: 14, color: notice.ok ? GR_INK : GR_ORANGE }}>
            {notice.text}
          </div>
        )}

        {packs && entityId && !error && (
          <>
            <div style={{ ...label, margin: "26px 0 10px" }}>Packs · one-time</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 10 }}>
              {packs.map((p) => {
                const perBlock = new Intl.NumberFormat("en-US", { style: "currency", currency: p.currency, maximumFractionDigits: 3 })
                  .format(p.price_cents / p.blocks / 100);
                return (
                  <div key={p.id} style={{ ...card, padding: "22px 22px 20px", display: "flex", flexDirection: "column", gap: 10 }}>
                    <div style={{ height: 44, background: GR_STRIPE, border: `1px solid ${GR_BORDER}`, display: "flex", alignItems: "center", padding: "0 14px" }}>
                      <span style={{ fontFamily: GR_MONO_FONT, fontSize: 13, color: GR_PRIMARY, letterSpacing: "0.8px" }}>+{p.blocks} BLOCKS</span>
                    </div>
                    <div style={{ fontSize: 30, fontWeight: 700, letterSpacing: "-0.8px" }}>{formatPrice(p.price_cents, p.currency)}</div>
                    <div style={{ fontFamily: GR_MONO_FONT, fontSize: 11, color: GR_MUTED }}>
                      ≈ {perBlock} per block · never expires
                    </div>
                    <button
                      disabled={busyPack !== null}
                      onClick={() => order(p)}
                      style={{
                        marginTop: 6, height: 44, fontSize: 14, fontWeight: 600, fontFamily: "inherit",
                        color: "#fff", background: GR_PRIMARY, border: "none",
                        cursor: busyPack ? "default" : "pointer", opacity: busyPack && busyPack !== p.id ? 0.5 : 1,
                      }}
                    >
                      {busyPack === p.id ? "Saving…" : `Add ${p.blocks} blocks`}
                    </button>
                  </div>
                );
              })}
            </div>
            <p style={{ fontSize: 12.5, color: GR_MUTED, margin: "12px 0 0" }}>
              Online payment opens soon. For now an order is saved as pending and nothing is charged. You can cancel a
              pending order at any time.
            </p>
          </>
        )}

        {entityId && !error && (
          <>
            <div style={{ ...label, margin: "32px 0 10px" }}>
              Orders{pending.length > 0 ? ` · ${pending.length} pending` : ""}
            </div>
            <div style={{ ...card, overflow: "hidden" }}>
              {orders.length === 0 ? (
                <div style={{ padding: "18px 22px", fontSize: 13.5, color: GR_MUTED }}>No orders yet.</div>
              ) : (
                orders.map((o) => {
                  const st = STATUS_COPY[o.status] ?? { text: o.status.toUpperCase(), color: GR_MUTED };
                  return (
                    <div key={o.id} style={{ display: "flex", alignItems: "center", gap: 14, padding: "14px 22px", borderBottom: "1px solid #F1EDF9", flexWrap: "wrap", background: o.status === "pending" ? GR_RAISED : "#fff" }}>
                      <span style={{ fontFamily: GR_MONO_FONT, fontSize: 12.5, color: GR_INK, minWidth: 110 }}>+{o.blocks} blocks</span>
                      <span style={{ fontSize: 13.5, color: GR_BODY, minWidth: 70 }}>{formatPrice(o.amount_cents, o.currency)}</span>
                      <span style={{ fontFamily: GR_MONO_FONT, fontSize: 10.5, letterSpacing: "0.6px", padding: "3px 8px", border: `1px solid ${st.color}`, color: st.color }}>{st.text}</span>
                      <span style={{ fontFamily: GR_MONO_FONT, fontSize: 11, color: GR_MUTED, flex: 1 }}>
                        {o.created_at ? new Date(o.created_at).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : ""}
                      </span>
                      {o.status === "pending" && (
                        <button
                          disabled={busyCancel === o.id}
                          onClick={() => cancel(o)}
                          style={{ fontSize: 12, fontWeight: 600, padding: "6px 12px", border: `1px solid ${GR_LILAC}`, background: "transparent", color: GR_PRIMARY, cursor: "pointer", fontFamily: "inherit" }}
                        >
                          {busyCancel === o.id ? "Cancelling…" : "Cancel"}
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
