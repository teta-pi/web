"use client";

import Link from "next/link";
import AppHeader, { APP_HEADER_H } from "@/components/AppHeader";
import { GR_INK, GR_MUTED, GR_PRIMARY, GR_BORDER } from "@/components/GridOfRecord";

// 3.29 (6.8 QA #9): rendered with HTTP 404 when page.tsx calls notFound() for
// a missing or private entity or block. Same card the client page shows.
// A client component because GR_* and APP_HEADER_H come from "use client"
// modules (a server import of a constant there gets a client reference).
export default function EntityNotFound() {
  return (
    <div style={{ minHeight: "100vh", background: "linear-gradient(180deg,#EEF2FC 0%,#FBFAF4 50%,#EDF1FB 100%)", color: GR_INK, fontFamily: "'Manrope','Trebuchet MS','Segoe UI',sans-serif", position: "relative" }}>
      <AppHeader />
      <div style={{ maxWidth: 880, margin: "0 auto", padding: `${APP_HEADER_H + 32}px 24px 80px` }}>
        <div style={{ background: "#fff", border: `1px solid ${GR_BORDER}`, padding: "48px 40px", textAlign: "center" }}>
          <div style={{ fontSize: 22, fontWeight: 700, color: GR_INK, marginBottom: 8 }}>Not found</div>
          <div style={{ fontSize: 14.5, color: GR_MUTED }}>This page doesn&apos;t exist or isn&apos;t public.</div>
          <Link href="/" style={{ display: "inline-block", marginTop: 20, fontSize: 14, fontWeight: 600, color: GR_PRIMARY, textDecoration: "none" }}>← Search entities</Link>
        </div>
      </div>
    </div>
  );
}
