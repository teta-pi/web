// 3.29 (6.8 QA #10): the address shown under an entity's name used to read
// `tetapi.dev/<slug>`, which is the landing site and 404s. The real public
// page is `<app>/e/<slug>`. The base comes from NEXT_PUBLIC_APP_URL
// (next.config.ts, default https://app.tetapi.dev), never a literal here.

export const APP_BASE = (process.env.NEXT_PUBLIC_APP_URL || "https://app.tetapi.dev").replace(/\/+$/, "");

/** Full public URL of an entity page, e.g. https://app.tetapi.dev/e/tetakta */
export function publicEntityUrl(slug: string, base: string = APP_BASE): string {
  return `${base.replace(/\/+$/, "")}/e/${encodeURIComponent(slug)}`;
}

/** The same URL as shown in the UI, without the scheme: app.tetapi.dev/e/tetakta */
export function publicEntityAddress(slug: string, base: string = APP_BASE): string {
  return publicEntityUrl(slug, base).replace(/^https?:\/\//, "");
}
