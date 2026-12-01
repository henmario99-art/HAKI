const SITE = "https://haki-sv.netlify.app";
const CATALOG_STORAGE = "https://uysfqzlihiosebqzvfrl.supabase.co/storage/v1/object/public/haki-public/";
const AGENCY_PHOTOS = "https://pedidosexpress.com.sv/uploads/cobertura/";
const THUMB_WIDTHS = [160, 320, 480, 800];
/** The store saves some photos as addresses relative to the site
 * ("images/x.webp") and uses generic drawings ("images/producto.svg") when a
 * garment has none: the first become full addresses, the second no photo.
 * With `width` (in pixels), store photos are served as a resized copy from
 * the site's image CDN, the same one the shop uses: originals are often
 * 1–3 MB, far too heavy for a 62 pt thumbnail on a phone. */
export function storeImageUrl(src?: string, width?: number) {
  if (!src || /^images\/(producto|tee-black|tee-gray|leggings|shorts)\.svg$/.test(src)) return undefined;
  if (/^(data:|file:|blob:)/.test(src)) return src;
  const absolute = /^https?:/.test(src) ? src : `${SITE}/${src.replace(/^\/+/, "")}`;
  if (!width) return absolute;
  // What the image CDN fetches: a path on the site, or the catalogue proxy
  // for photos uploaded to the public Storage bucket. Anything else as is.
  let source = "";
  if (absolute.startsWith(`${SITE}/`)) source = absolute.slice(SITE.length).split("#")[0];
  else if (absolute.startsWith(CATALOG_STORAGE)) {
    const path = decodeURIComponent(absolute.slice(CATALOG_STORAGE.length).split("?")[0]);
    if (/^catalog\/[a-z0-9][a-z0-9._-]{0,239}\.(?:jpe?g|png|webp|avif)$/i.test(path))
      source = `/.netlify/functions/catalog-image?path=${encodeURIComponent(path)}`;
  }
  if (!source || source.startsWith("/.netlify/images") || /\.(svg|gif)(\?|$)/i.test(source)) return absolute;
  const w = THUMB_WIDTHS.find((x) => x >= width) ?? THUMB_WIDTHS[THUMB_WIDTHS.length - 1];
  return `${SITE}/.netlify/images?url=${encodeURIComponent(source)}&w=${w}&q=75`;
}
/** A light copy of an agency's poster (the originals weigh up to 1 MB), through
 * the same image CDN. Only the carrier's own photos: the site allows no other
 * outside address (netlify.toml, remote_images). */
export function agencyThumbUrl(image?: string) {
  if (!image?.startsWith(AGENCY_PHOTOS)) return undefined;
  return `${SITE}/.netlify/images?url=${encodeURIComponent(image)}&w=320&q=75`;
}
