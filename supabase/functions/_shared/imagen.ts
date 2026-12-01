// Checks the real content of an image and writes it again without metadata or
// anything hidden after its end. Only still JPEG, PNG and WebP.
export const MAX_IMAGE_BYTES = 4_300_000; // 4.1 MB: what fits in the site's 6 MB request once in base64.
const MAX_SIDE = 10000;
const MAX_PIXELS = 50_000_000;

export interface CleanImage { bytes: Uint8Array; mime: string; ext: string; width: number; height: number }
class BadImage extends Error {}
const bad = (): never => { throw new BadImage('imagen'); };

function join(parts: Uint8Array[]) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const part of parts) { out.set(part, at); at += part.length; }
  return out;
}
function checkSize(width: number, height: number) {
  if (!(width >= 1 && height >= 1 && width <= MAX_SIDE && height <= MAX_SIDE && width * height <= MAX_PIXELS)) bad();
}

function jpeg(b: Uint8Array): CleanImage {
  const parts: Uint8Array[] = [b.subarray(0, 2)];
  let i = 2, width = 0, height = 0, scans = 0, hasTable = false;
  for (;;) {
    if (b[i] !== 0xff) bad();
    while (b[i] === 0xff && b[i + 1] === 0xff) i++;
    const marker = b[i + 1];
    if (marker === undefined) bad();
    if (marker === 0xd9) break;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) bad();
    const length = (b[i + 2] << 8) | b[i + 3];
    if (!(length >= 2) || i + 2 + length > b.length) bad();
    const segment = b.subarray(i, i + 2 + length);
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      if (width || length < 11) bad();
      height = (segment[5] << 8) | segment[6];
      width = (segment[7] << 8) | segment[8];
      checkSize(width, height);
    }
    if (marker === 0xc4) hasTable = true;
    // APP0 (JFIF), APP2 (colour profile) and APP14 (Adobe colours) stay; EXIF,
    // location, comments and the rest go.
    const keep = marker === 0xe0 || marker === 0xee || (marker === 0xe2 && new TextDecoder('latin1').decode(segment.subarray(4, 15)) === 'ICC_PROFILE') || (marker < 0xe0 && marker !== 0xfe);
    if (keep) parts.push(segment);
    i += 2 + length;
    if (marker === 0xda) {
      if (!width || !hasTable) bad();
      scans++;
      const start = i;
      for (;;) {
        if (i >= b.length - 1) bad();
        if (b[i] === 0xff && b[i + 1] !== 0x00 && b[i + 1] !== 0xff && !(b[i + 1] >= 0xd0 && b[i + 1] <= 0xd7)) break;
        i++;
      }
      if (i - start < 2) bad();
      parts.push(b.subarray(start, i));
    }
  }
  if (!scans) bad();
  parts.push(new Uint8Array([0xff, 0xd9]));
  return { bytes: join(parts), mime: 'image/jpeg', ext: 'jpg', width, height };
}

let crcTable: Uint32Array | null = null;
function crc32(bytes: Uint8Array) {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcTable[n] = c >>> 0; }
  }
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = crcTable[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function png(b: Uint8Array): CleanImage {
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const parts: Uint8Array[] = [b.subarray(0, 8)];
  const allowed = new Set(['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'gAMA', 'cHRM', 'sRGB', 'iCCP', 'pHYs', 'bKGD', 'sBIT']);
  let i = 8, width = 0, height = 0, data = 0, first = true;
  for (;;) {
    if (i + 12 > b.length) bad();
    const length = view.getUint32(i);
    if (length > b.length - i - 12) bad();
    const type = new TextDecoder('latin1').decode(b.subarray(i + 4, i + 8));
    if (view.getUint32(i + 8 + length) !== crc32(b.subarray(i + 4, i + 8 + length))) bad();
    if (first !== (type === 'IHDR')) bad();
    if (first) {
      if (length !== 13) bad();
      width = view.getUint32(i + 8); height = view.getUint32(i + 12);
      checkSize(width, height);
      const depth = b[i + 16], color = b[i + 17];
      if (![1, 2, 4, 8, 16].includes(depth) || ![0, 2, 3, 4, 6].includes(color) || b[i + 18] !== 0 || b[i + 19] !== 0 || b[i + 20] > 1) bad();
      first = false;
    }
    if (type === 'IDAT') data += length;
    if (type === 'acTL') bad();
    if (!allowed.has(type) && !(b[i + 4] & 0x20)) bad(); // unknown critical chunk
    if (allowed.has(type)) parts.push(b.subarray(i, i + 12 + length));
    i += 12 + length;
    if (type === 'IEND') break;
  }
  if (!data) bad();
  return { bytes: join(parts), mime: 'image/png', ext: 'png', width, height };
}

function webp(b: Uint8Array): CleanImage {
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const end = view.getUint32(4, true) + 8;
  if (end > b.length || end < 20) bad();
  const parts: Uint8Array[] = [];
  let i = 12, width = 0, height = 0, frames = 0;
  while (i + 8 <= end) {
    const type = new TextDecoder('latin1').decode(b.subarray(i, i + 4));
    const length = view.getUint32(i + 4, true);
    const padded = length + (length & 1);
    if (i + 8 + length > end) bad();
    const chunk = b.slice(i, Math.min(i + 8 + padded, end));
    const body = i + 8;
    if (type === 'ANIM' || type === 'ANMF') bad();
    if (type === 'VP8 ') {
      if (length < 10 || b[body + 3] !== 0x9d || b[body + 4] !== 0x01 || b[body + 5] !== 0x2a) bad();
      width = view.getUint16(body + 6, true) & 0x3fff; height = view.getUint16(body + 8, true) & 0x3fff; frames++;
    } else if (type === 'VP8L') {
      if (length < 5 || b[body] !== 0x2f) bad();
      const bits = view.getUint32(body + 1, true);
      width = (bits & 0x3fff) + 1; height = ((bits >>> 14) & 0x3fff) + 1; frames++;
    } else if (type === 'VP8X') {
      if (length < 10) bad();
      chunk[8] &= ~0x0e; // no EXIF, XMP or animation
    }
    if (['VP8 ', 'VP8L', 'VP8X', 'ALPH', 'ICCP'].includes(type)) {
      parts.push(chunk);
      if (chunk.length < 8 + padded) parts.push(new Uint8Array(8 + padded - chunk.length));
    }
    i += 8 + padded;
  }
  if (frames !== 1) bad();
  checkSize(width, height);
  const content = join(parts);
  const head = new Uint8Array(12);
  head.set([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);
  new DataView(head.buffer).setUint32(4, content.length + 4, true);
  return { bytes: join([head, content]), mime: 'image/webp', ext: 'webp', width, height };
}

/** The image ready to keep, or null when it is not one of the allowed kinds. */
export function cleanImage(bytes: Uint8Array): CleanImage | null {
  try {
    if (bytes.length < 40) return null;
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return jpeg(bytes);
    if ([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => bytes[i] === v)) return png(bytes);
    if (new TextDecoder('latin1').decode(bytes.subarray(0, 4)) === 'RIFF' && new TextDecoder('latin1').decode(bytes.subarray(8, 12)) === 'WEBP') return webp(bytes);
    return null;
  } catch {
    return null;
  }
}

/** Checks the length of the text BEFORE decoding it. */
export function decodeBase64(value: unknown): Uint8Array | null {
  if (typeof value !== 'string' || !value.length || value.length > Math.ceil(MAX_IMAGE_BYTES / 3) * 4) return null;
  if (value.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) return null;
  try {
    return Uint8Array.from(atob(value), c => c.charCodeAt(0));
  } catch {
    return null;
  }
}
