/**
 * Cuts a small PNG into an anti-aliased circle with transparent corners.
 * Pure TypeScript (no native code, no dependencies), so it runs in Expo Go and
 * in Node tests. Used for the profile photo in the native iOS tab bar, which
 * draws images as-is and cannot round them itself.
 */

// ---------- inflate (RFC 1951), canonical Huffman decoding ----------

type Huffman = { counts: Uint16Array; symbols: Uint16Array };

function buildHuffman(lengths: ArrayLike<number>, offset: number, n: number): Huffman {
  const counts = new Uint16Array(16);
  const symbols = new Uint16Array(n);
  for (let i = 0; i < n; i++) counts[lengths[offset + i]]++;
  counts[0] = 0;
  const offs = new Uint16Array(16);
  for (let i = 1; i < 16; i++) offs[i] = offs[i - 1] + counts[i - 1];
  for (let i = 0; i < n; i++) {
    const length = lengths[offset + i];
    if (length) symbols[offs[length]++] = i;
  }
  return { counts, symbols };
}

const LENGTH_BASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LENGTH_EXTRA = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DIST_BASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
const DIST_EXTRA = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
const CODE_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

let fixedTables: [Huffman, Huffman] | null = null;
function fixed(): [Huffman, Huffman] {
  if (fixedTables) return fixedTables;
  const lengths = new Uint8Array(288 + 30);
  for (let i = 0; i < 144; i++) lengths[i] = 8;
  for (let i = 144; i < 256; i++) lengths[i] = 9;
  for (let i = 256; i < 280; i++) lengths[i] = 7;
  for (let i = 280; i < 288; i++) lengths[i] = 8;
  for (let i = 288; i < 318; i++) lengths[i] = 5;
  fixedTables = [buildHuffman(lengths, 0, 288), buildHuffman(lengths, 288, 30)];
  return fixedTables;
}

export function inflateRaw(src: Uint8Array, expectedSize = 0): Uint8Array {
  let out = new Uint8Array(Math.max(1024, expectedSize));
  let size = 0;
  const ensure = (extra: number) => {
    if (size + extra <= out.length) return;
    const next = new Uint8Array(Math.max(out.length * 2, size + extra));
    next.set(out.subarray(0, size));
    out = next;
  };
  let pos = 0;
  let bitBuffer = 0;
  let bitCount = 0;
  const bit = () => {
    if (!bitCount) {
      if (pos >= src.length) throw new Error("PNG truncado");
      bitBuffer = src[pos++];
      bitCount = 8;
    }
    const value = bitBuffer & 1;
    bitBuffer >>>= 1;
    bitCount--;
    return value;
  };
  const bits = (n: number) => {
    let value = 0;
    for (let i = 0; i < n; i++) value |= bit() << i;
    return value;
  };
  const decode = ({ counts, symbols }: Huffman) => {
    let code = 0;
    let first = 0;
    let index = 0;
    for (let length = 1; length < 16; length++) {
      code |= bit();
      const count = counts[length];
      if (code - count < first) return symbols[index + (code - first)];
      index += count;
      first += count;
      first <<= 1;
      code <<= 1;
    }
    throw new Error("Código Huffman no válido");
  };

  let last = 0;
  while (!last) {
    last = bit();
    const type = bits(2);
    if (type === 0) {
      bitCount = 0; // stored blocks start on a byte boundary
      const length = src[pos] | (src[pos + 1] << 8);
      pos += 4;
      ensure(length);
      out.set(src.subarray(pos, pos + length), size);
      size += length;
      pos += length;
      continue;
    }
    let literals: Huffman;
    let distances: Huffman;
    if (type === 1) [literals, distances] = fixed();
    else if (type === 2) {
      const hlit = bits(5) + 257;
      const hdist = bits(5) + 1;
      const hclen = bits(4) + 4;
      const codeLengths = new Uint8Array(19);
      for (let i = 0; i < hclen; i++) codeLengths[CODE_ORDER[i]] = bits(3);
      const codeTable = buildHuffman(codeLengths, 0, 19);
      const lengths = new Uint8Array(hlit + hdist);
      for (let i = 0; i < hlit + hdist; ) {
        const symbol = decode(codeTable);
        if (symbol < 16) lengths[i++] = symbol;
        else {
          let repeat = 0;
          let value = 0;
          if (symbol === 16) {
            value = lengths[i - 1];
            repeat = 3 + bits(2);
          } else if (symbol === 17) repeat = 3 + bits(3);
          else repeat = 11 + bits(7);
          while (repeat--) lengths[i++] = value;
        }
      }
      literals = buildHuffman(lengths, 0, hlit);
      distances = buildHuffman(lengths, hlit, hdist);
    } else throw new Error("Bloque deflate no válido");

    for (;;) {
      const symbol = decode(literals);
      if (symbol < 256) {
        ensure(1);
        out[size++] = symbol;
      } else if (symbol === 256) break;
      else {
        const l = symbol - 257;
        const length = LENGTH_BASE[l] + bits(LENGTH_EXTRA[l]);
        const d = decode(distances);
        const distance = DIST_BASE[d] + bits(DIST_EXTRA[d]);
        ensure(length);
        for (let i = 0; i < length; i++, size++) out[size] = out[size - distance];
      }
    }
  }
  return out.subarray(0, size);
}

// ---------- PNG read / write ----------

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const readU32 = (b: Uint8Array, i: number) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

/** Decodes an 8-bit, non-interlaced RGB or RGBA PNG into RGBA pixels. */
export function decodePng(png: Uint8Array) {
  if (!SIGNATURE.every((value, i) => png[i] === value)) throw new Error("No es un PNG");
  let width = 0;
  let height = 0;
  let channels = 0;
  const parts: Uint8Array[] = [];
  for (let i = 8; i < png.length; ) {
    const length = readU32(png, i);
    const type = String.fromCharCode(png[i + 4], png[i + 5], png[i + 6], png[i + 7]);
    const data = png.subarray(i + 8, i + 8 + length);
    if (type === "IHDR") {
      width = readU32(data, 0);
      height = readU32(data, 4);
      const depth = data[8];
      const color = data[9];
      if (depth !== 8 || data[12] !== 0 || (color !== 2 && color !== 6))
        throw new Error("Formato PNG no admitido");
      channels = color === 6 ? 4 : 3;
    } else if (type === "IDAT") parts.push(data);
    else if (type === "IEND") break;
    i += 12 + length;
  }
  const total = parts.reduce((n, part) => n + part.length, 0);
  const zlib = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    zlib.set(part, offset);
    offset += part.length;
  }
  const stride = width * channels;
  const raw = inflateRaw(zlib.subarray(2), (stride + 1) * height);
  const pixels = new Uint8Array(width * height * 4);
  const previous = new Uint8Array(stride);
  const line = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const start = y * (stride + 1);
    const filter = raw[start];
    for (let x = 0; x < stride; x++) {
      const value = raw[start + 1 + x];
      const a = x >= channels ? line[x - channels] : 0;
      const b = previous[x];
      const c = x >= channels ? previous[x - channels] : 0;
      let predictor = 0;
      if (filter === 1) predictor = a;
      else if (filter === 2) predictor = b;
      else if (filter === 3) predictor = (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        predictor = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      line[x] = (value + predictor) & 0xff;
    }
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      pixels[o] = line[x * channels];
      pixels[o + 1] = line[x * channels + 1];
      pixels[o + 2] = line[x * channels + 2];
      pixels[o + 3] = channels === 4 ? line[x * channels + 3] : 255;
    }
    previous.set(line);
  }
  return { width, height, pixels };
}

/** Encodes RGBA pixels as a PNG using stored (uncompressed) deflate blocks:
 * tiny icons stay small and no compressor is needed. */
export function encodePng(width: number, height: number, pixels: Uint8Array) {
  const stride = width * 4;
  const raw = new Uint8Array((stride + 1) * height);
  for (let y = 0; y < height; y++) raw.set(pixels.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  const blocks = Math.max(1, Math.ceil(raw.length / 65535));
  const zlib = new Uint8Array(2 + raw.length + blocks * 5 + 4);
  zlib[0] = 0x78;
  zlib[1] = 0x01;
  let o = 2;
  for (let i = 0; i < blocks; i++) {
    const chunk = raw.subarray(i * 65535, Math.min(raw.length, (i + 1) * 65535));
    zlib[o++] = i === blocks - 1 ? 1 : 0;
    zlib[o++] = chunk.length & 0xff;
    zlib[o++] = chunk.length >> 8;
    zlib[o++] = ~chunk.length & 0xff;
    zlib[o++] = (~chunk.length >> 8) & 0xff;
    zlib.set(chunk, o);
    o += chunk.length;
  }
  let s1 = 1;
  let s2 = 0;
  for (let i = 0; i < raw.length; i++) {
    s1 = (s1 + raw[i]) % 65521;
    s2 = (s2 + s1) % 65521;
  }
  const adler = ((s2 << 16) | s1) >>> 0;
  zlib[o++] = adler >>> 24;
  zlib[o++] = (adler >>> 16) & 0xff;
  zlib[o++] = (adler >>> 8) & 0xff;
  zlib[o++] = adler & 0xff;

  const ihdr = new Uint8Array(13);
  const view = new DataView(ihdr.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  ihdr.set([8, 6, 0, 0, 0], 8);
  const chunks: [string, Uint8Array][] = [["IHDR", ihdr], ["IDAT", zlib], ["IEND", new Uint8Array(0)]];
  const size = 8 + chunks.reduce((n, [, data]) => n + 12 + data.length, 0);
  const png = new Uint8Array(size);
  png.set(SIGNATURE, 0);
  let p = 8;
  for (const [type, data] of chunks) {
    const body = new Uint8Array(4 + data.length);
    for (let i = 0; i < 4; i++) body[i] = type.charCodeAt(i);
    body.set(data, 4);
    new DataView(png.buffer).setUint32(p, data.length);
    png.set(body, p + 4);
    new DataView(png.buffer).setUint32(p + 4 + body.length, crc32(body));
    p += 12 + data.length;
  }
  return png;
}

/** Keeps a centered circle (smooth 1 px edge); the corners become transparent. */
export function circlePng(png: Uint8Array) {
  const { width, height, pixels } = decodePng(png);
  const radius = Math.min(width, height) / 2;
  const cx = width / 2;
  const cy = height / 2;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const distance = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      const coverage = Math.max(0, Math.min(1, radius - distance + 0.5));
      const o = (y * width + x) * 4 + 3;
      pixels[o] = Math.round(pixels[o] * coverage);
    }
  }
  return encodePng(width, height, pixels);
}

// ---------- base64 (atob/btoa exist in Hermes and Node) ----------

export function base64ToBytes(base64: string) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function bytesToBase64(bytes: Uint8Array) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}
