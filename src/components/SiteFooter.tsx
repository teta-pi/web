/** Site-wide footer rendered once from the root layout, so it sits under every
 *  page (app pages and the public /e/<slug> pages alike). Kept deliberately
 *  quiet: muted text colour and the same small size as the app's secondary
 *  text. The app has a single (light) theme; the colour comes from
 *  --text-muted so it follows the palette if that ever changes. */
export default function SiteFooter() {
  return (
    <footer className="tp-site-footer">
      developed by{" "}
      <a href="https://hellfiresol.com" target="_blank" rel="noopener">
        Hellfire
      </a>
    </footer>
  );
}
