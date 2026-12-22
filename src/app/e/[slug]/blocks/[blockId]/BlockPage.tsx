"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import AppHeader from "@/components/AppHeader";
import { mediaUrl } from "@/lib/api";
import { otsUrlsByMediaId } from "@/lib/proofSignals";

const INDIGO = "#5B45C9";
const SUN = "#F59A2E";
const TEXT = "#1A1035";
const TEXT_SEC = "#5A4F78";
const MUTED = "#9088B0";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

const glass: React.CSSProperties = {
  background: "rgba(255,255,255,0.55)",
  border: "1px solid rgba(255,255,255,0.7)",
  borderRadius: 18,
  boxShadow: "0 12px 40px rgba(45,55,120,0.10), inset 0 1px 0 rgba(255,255,255,0.85)",
  backdropFilter: "blur(20px) saturate(140%)",
  WebkitBackdropFilter: "blur(20px) saturate(140%)",
};

interface PublicBlockMedia {
  id: string;
  type: string;
  storage_url: string;
  original_hash: string | null;
  // c2pa_verified/c2pa_signer are still returned but never rendered (gated
  // server-side, S-26 / 3.26). device_signature_verified is the real
  // signature fact: an ECDSA P-256 check against the paired Pi CAM's key
  // (api 1.29), shown since 3.28.
  c2pa_verified: boolean;
  c2pa_signer: string | null;
  device_upload?: boolean;
  device_signature_verified?: boolean;
  bitcoin_confirmed: boolean;
  bitcoin_block: number | null;
  uploaded_at: string;
}

export interface PublicBlock {
  id: string;
  business_id: string;
  title: string;
  description: string | null;
  order: number;
  is_public: boolean;
  verification_status: string;
  media: PublicBlockMedia[];
  created_at: string;
}

// initialBlock: read server-side by page.tsx (3.29); null when that read
// failed, and then this page fetches the block itself as before.
export default function PublicBlockPage({ initialBlock = null }: { initialBlock?: PublicBlock | null }) {
  const params = useParams<{ slug: string; blockId: string }>();
  const [block, setBlock] = useState<PublicBlock | null>(initialBlock);
  const [notFound, setNotFound] = useState(false);
  const [ots, setOts] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!params?.blockId || initialBlock) return;
    fetch(`${API_BASE}/api/v1/blocks/${encodeURIComponent(params.blockId)}`)
      .then((r) => { if (!r.ok) throw new Error(); return r.json(); })
      .then(setBlock)
      .catch(() => setNotFound(true));
  }, [params?.blockId, initialBlock]);

  // .ots links come only from the api's own /proof (3.28); a failed read
  // just leaves them off.
  useEffect(() => {
    if (!block?.business_id) return;
    fetch(`${API_BASE}/api/v1/businesses/${encodeURIComponent(block.business_id)}/proof`)
      .then((r) => (r.ok ? r.json() : null))
      .then((proof) => setOts(otsUrlsByMediaId(proof, API_BASE)))
      .catch(() => {});
  }, [block?.business_id]);

  return (
    <div style={{ minHeight: "100vh", background: "linear-gradient(180deg,#EEF2FC 0%,#FBFAF4 50%,#EDF1FB 100%)", color: TEXT, fontFamily: "'Manrope','Trebuchet MS','Segoe UI',sans-serif", position: "relative" }}>
      <AppHeader />

      <div style={{ maxWidth: 760, margin: "0 auto", padding: "110px 24px 80px" }}>
        <Link href={`/e/${params?.slug}`} style={{ display: "inline-block", marginBottom: 16, fontSize: 13, fontWeight: 600, color: INDIGO, textDecoration: "none" }}>
          ← Back to profile
        </Link>

        {notFound && (
          <div style={{ ...glass, padding: "48px 40px", textAlign: "center" }}>
            <div style={{ fontSize: 22, fontWeight: 700, marginBottom: 8 }}>Block not found</div>
            <div style={{ fontSize: 14.5, color: TEXT_SEC }}>This block doesn&apos;t exist or isn&apos;t public.</div>
          </div>
        )}

        {!block && !notFound && (
          <div style={{ textAlign: "center", color: MUTED, fontSize: 14, paddingTop: 60 }}>Loading…</div>
        )}

        {block && (
          <div style={{ ...glass, padding: "34px 36px" }}>
            <h1 style={{ fontSize: 26, fontWeight: 700, letterSpacing: "-0.5px", margin: 0 }}>{block.title}</h1>
            {block.description && (
              <p style={{ fontSize: 15, color: TEXT_SEC, lineHeight: 1.6, margin: "14px 0 0" }}>{block.description}</p>
            )}

            {block.media.length > 0 ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 16, marginTop: 24 }}>
                {block.media.map((m) => {
                  const url = mediaUrl(m.storage_url);
                  return (
                    <div key={m.id} style={{ border: "1px solid rgba(26,16,53,0.08)", borderRadius: 12, overflow: "hidden" }}>
                      {url && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={url}
                          alt=""
                          style={{ width: "100%", maxHeight: 420, objectFit: "contain", display: "block", background: "#F3F1FA" }}
                          onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }}
                        />
                      )}
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", padding: "10px 14px" }}>
                        {url && (
                          <a href={url} target="_blank" rel="noreferrer" style={{ fontSize: 12.5, fontWeight: 600, color: INDIGO, textDecoration: "none" }}>
                            View original
                          </a>
                        )}
                        {m.original_hash && (
                          <span style={{ fontSize: 11.5, fontFamily: "ui-monospace,monospace", color: MUTED }}>
                            #sha256:{m.original_hash.slice(0, 16)}…
                          </span>
                        )}
                        {m.device_signature_verified === true ? (
                          <span style={{ fontSize: 11.5, fontFamily: "ui-monospace,monospace", color: INDIGO }}>device:signed</span>
                        ) : m.device_upload ? (
                          <span style={{ fontSize: 11.5, fontFamily: "ui-monospace,monospace", color: MUTED }}>device upload · no signature</span>
                        ) : null}
                        {m.bitcoin_confirmed ? (
                          <span style={{ fontSize: 11.5, fontFamily: "ui-monospace,monospace", color: SUN }}>btc:ts:confirmed{m.bitcoin_block ? ` #${m.bitcoin_block}` : ""}</span>
                        ) : (
                          <span style={{ fontSize: 11.5, fontFamily: "ui-monospace,monospace", color: MUTED }}>btc:ts:pending</span>
                        )}
                        {ots[m.id] && (
                          <a href={ots[m.id]} download rel="noopener" style={{ fontSize: 12.5, fontWeight: 600, color: INDIGO, textDecoration: "none" }}>
                            .ots proof ↓
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div style={{ fontSize: 13.5, color: MUTED, marginTop: 20 }}>No media attached to this block.</div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
