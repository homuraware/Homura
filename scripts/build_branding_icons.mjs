#!/usr/bin/env node
/**
 * Homura Branding Icon Builder (Zero external dependencies)
 *
 * Reads optional custom RGBA PNG overrides:
 *   - branding/homura/custom-logo.png
 *   - branding/homura/custom-favicon.png
 * or synthesizes the starter Dark Flames Gothic Crest PNG frames, then generates:
 *   - Gecko / Desktop PNGs: default16, 22, 24, 32, 48, 64, 128, 256, 512.png
 *   - Windows Start Tiles:  VisualElements/SmallLogo.png (70), Logo.png (150)
 *   - Windows ICO bundles:  homura.ico, document.ico, firefox.ico (16..256), favicon.ico (16,32,48)
 *   - Future Android icons: android/mipmap-{mdpi,hdpi,xhdpi,xxhdpi,xxxhdpi}/ic_launcher.png
 */

import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BRAND_DIR = path.resolve(__dirname, "..", "branding", "homura");

export const DESKTOP_PNG_SIZES = [16, 22, 24, 32, 48, 64, 128, 256, 512];
export const ICO_SIZES = [16, 32, 48, 64, 128, 256];
export const FAVICON_SIZES = [16, 32, 48];
export const VISUAL_ELEMENT_SIZES = [
  ["SmallLogo.png", 70],
  ["Logo.png", 150],
];
export const ANDROID_MIPMAPS = [
  ["mipmap-mdpi", 48],
  ["mipmap-hdpi", 72],
  ["mipmap-xhdpi", 96],
  ["mipmap-xxhdpi", 144],
  ["mipmap-xxxhdpi", 192],
];

const CRC_TABLE = (() => {
  const tbl = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    tbl[n] = c >>> 0;
  }
  return tbl;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

/**
 * Encode raw RGBA pixel buffer into a valid PNG buffer.
 */
export function encodePngRgba(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    Buffer.from(rgba.buffer, rgba.byteOffset + y * stride, stride).copy(
      raw,
      y * (stride + 1) + 1
    );
  }
  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk("IHDR", ihdr),
    makeChunk("IDAT", compressed),
    makeChunk("IEND", Buffer.alloc(0)),
  ]);
}

/**
 * Decode an 8-bit RGB or RGBA non-interlaced PNG buffer into `{ width, height, rgba }`.
 */
export function decodePngRgba(buf) {
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  for (let i = 0; i < 8; i++) {
    if (buf[i] !== sig[i]) throw new Error("Not a valid PNG file");
  }
  let offset = 8;
  let width = 0;
  let height = 0;
  let colorType = 6;
  const idatChunks = [];

  while (offset < buf.length) {
    const len = buf.readUInt32BE(offset);
    const type = buf.toString("ascii", offset + 4, offset + 8);
    const data = buf.subarray(offset + 8, offset + 8 + len);
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      const bitDepth = data[8];
      colorType = data[9];
      const interlace = data[12];
      if (bitDepth !== 8 || (colorType !== 6 && colorType !== 2) || interlace !== 0) {
        throw new Error("Custom PNG must be 8-bit non-interlaced RGB or RGBA");
      }
    } else if (type === "IDAT") {
      idatChunks.push(data);
    } else if (type === "IEND") {
      break;
    }
    offset += 12 + len;
  }

  const bpp = colorType === 6 ? 4 : 3;
  const scanlineBytes = width * bpp;
  const inflated = zlib.inflateSync(Buffer.concat(idatChunks));
  const recon = new Uint8Array(width * height * bpp);

  function paeth(a, b, c) {
    const p = a + b - c;
    const pa = Math.abs(p - a);
    const pb = Math.abs(p - b);
    const pc = Math.abs(p - c);
    if (pa <= pb && pa <= pc) return a;
    if (pb <= pc) return b;
    return c;
  }

  for (let y = 0; y < height; y++) {
    const inRow = y * (scanlineBytes + 1);
    const filter = inflated[inRow];
    const outRow = y * scanlineBytes;
    const prevRow = (y - 1) * scanlineBytes;

    for (let i = 0; i < scanlineBytes; i++) {
      const x = inflated[inRow + 1 + i];
      const a = i >= bpp ? recon[outRow + i - bpp] : 0;
      const b = y > 0 ? recon[prevRow + i] : 0;
      const c = y > 0 && i >= bpp ? recon[prevRow + i - bpp] : 0;

      if (filter === 0) recon[outRow + i] = x;
      else if (filter === 1) recon[outRow + i] = (x + a) & 0xff;
      else if (filter === 2) recon[outRow + i] = (x + b) & 0xff;
      else if (filter === 3) recon[outRow + i] = (x + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) recon[outRow + i] = (x + paeth(a, b, c)) & 0xff;
      else throw new Error(`Unsupported PNG filter type ${filter}`);
    }
  }

  if (bpp === 4) return { width, height, rgba: recon };
  const rgba = new Uint8Array(width * height * 4);
  for (let p = 0; p < width * height; p++) {
    rgba[p * 4] = recon[p * 3];
    rgba[p * 4 + 1] = recon[p * 3 + 1];
    rgba[p * 4 + 2] = recon[p * 3 + 2];
    rgba[p * 4 + 3] = 255;
  }
  return { width, height, rgba };
}

/**
 * Downsample in premultiplied-alpha space with iterative 2x box mipmaps followed by
 * bilinear sampling, preventing aliasing and translucent-edge halos on large logos.
 */
function halvePremul(src) {
  const nw = Math.max(1, Math.floor(src.width / 2));
  const nh = Math.max(1, Math.floor(src.height / 2));
  const out = new Float32Array(nw * nh * 4);
  for (let y = 0; y < nh; y++) {
    const sy = y * 2;
    const sy1 = Math.min(src.height - 1, sy + 1);
    for (let x = 0; x < nw; x++) {
      const sx = x * 2;
      const sx1 = Math.min(src.width - 1, sx + 1);
      const i00 = (sy * src.width + sx) * 4;
      const i10 = (sy * src.width + sx1) * 4;
      const i01 = (sy1 * src.width + sx) * 4;
      const i11 = (sy1 * src.width + sx1) * 4;
      const dst = (y * nw + x) * 4;
      for (let c = 0; c < 4; c++) {
        out[dst + c] = 0.25 * (src.data[i00 + c] + src.data[i10 + c] + src.data[i01 + c] + src.data[i11 + c]);
      }
    }
  }
  return { width: nw, height: nh, data: out };
}

export function resizeRgba(src, targetSize) {
  if (src.width === targetSize && src.height === targetSize) return src.rgba;

  // Convert to premultiplied float RGBA
  let mip = {
    width: src.width,
    height: src.height,
    data: new Float32Array(src.width * src.height * 4),
  };
  for (let p = 0; p < src.width * src.height; p++) {
    const a = src.rgba[p * 4 + 3] / 255;
    mip.data[p * 4] = src.rgba[p * 4] * a;
    mip.data[p * 4 + 1] = src.rgba[p * 4 + 1] * a;
    mip.data[p * 4 + 2] = src.rgba[p * 4 + 2] * a;
    mip.data[p * 4 + 3] = src.rgba[p * 4 + 3];
  }

  while (mip.width >= targetSize * 2 && mip.height >= targetSize * 2) {
    mip = halvePremul(mip);
  }

  const out = new Uint8Array(targetSize * targetSize * 4);
  const scaleX = mip.width / targetSize;
  const scaleY = mip.height / targetSize;

  for (let y = 0; y < targetSize; y++) {
    const sy = Math.min(mip.height - 1, (y + 0.5) * scaleY - 0.5);
    const y0 = Math.max(0, Math.floor(sy));
    const y1 = Math.min(mip.height - 1, y0 + 1);
    const fy = Math.max(0, sy - y0);

    for (let x = 0; x < targetSize; x++) {
      const sx = Math.min(mip.width - 1, (x + 0.5) * scaleX - 0.5);
      const x0 = Math.max(0, Math.floor(sx));
      const x1 = Math.min(mip.width - 1, x0 + 1);
      const fx = Math.max(0, sx - x0);

      const dst = (y * targetSize + x) * 4;
      const sample = (c) => {
        const p00 = mip.data[(y0 * mip.width + x0) * 4 + c];
        const p10 = mip.data[(y0 * mip.width + x1) * 4 + c];
        const p01 = mip.data[(y1 * mip.width + x0) * 4 + c];
        const p11 = mip.data[(y1 * mip.width + x1) * 4 + c];
        const top = p00 + (p10 - p00) * fx;
        const bot = p01 + (p11 - p01) * fx;
        return top + (bot - top) * fy;
      };

      const alpha = sample(3);
      if (alpha > 0.5) {
        const inv = 255 / alpha;
        out[dst] = Math.min(255, Math.max(0, Math.round(sample(0) * inv)));
        out[dst + 1] = Math.min(255, Math.max(0, Math.round(sample(1) * inv)));
        out[dst + 2] = Math.min(255, Math.max(0, Math.round(sample(2) * inv)));
        out[dst + 3] = Math.min(255, Math.max(0, Math.round(alpha)));
      }
    }
  }
  return out;
}

/**
 * Fallback starter Homura Dark Flames Crest when no custom-logo.png is supplied.
 */
export function renderStarterCrestRgba(size) {
  const rgba = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const ny = (y + 0.5) / size * 2 - 1;
    for (let x = 0; x < size; x++) {
      const nx = (x + 0.5) / size * 2 - 1;
      const diamond = Math.abs(nx) + Math.abs(ny);
      if (diamond > 0.96) continue;
      const idx = (y * size + x) * 4;
      rgba[idx] = diamond > 0.87 ? 235 : 14;
      rgba[idx + 1] = diamond > 0.87 ? 72 : 10;
      rgba[idx + 2] = diamond > 0.87 ? 32 : 18;
      rgba[idx + 3] = diamond > 0.92 ? Math.round(((0.96 - diamond) / 0.04) * 255) : 255;
    }
  }
  return rgba;
}

export function buildIcoBuffer(entries) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(entries.length, 4);

  let dataOffset = 6 + entries.length * 16;
  const dirBuffers = [];
  const dataBuffers = [];

  for (const entry of entries) {
    const dir = Buffer.alloc(16);
    dir[0] = entry.size >= 256 ? 0 : entry.size;
    dir[1] = entry.size >= 256 ? 0 : entry.size;
    dir.writeUInt16LE(1, 4);
    dir.writeUInt16LE(32, 6);
    dir.writeUInt32LE(entry.png.length, 8);
    dir.writeUInt32LE(dataOffset, 12);
    dirBuffers.push(dir);
    dataBuffers.push(entry.png);
    dataOffset += entry.png.length;
  }
  return Buffer.concat([header, ...dirBuffers, ...dataBuffers]);
}

export function buildAllIcons(brandDir = BRAND_DIR) {
  fs.mkdirSync(brandDir, { recursive: true });

  const customLogoPath = path.join(brandDir, "custom-logo.png");
  const customFaviconPath = path.join(brandDir, "custom-favicon.png");
  const logoSrc = fs.existsSync(customLogoPath) ? decodePngRgba(fs.readFileSync(customLogoPath)) : null;
  const favSrc = fs.existsSync(customFaviconPath) ? decodePngRgba(fs.readFileSync(customFaviconPath)) : null;

  const renderForSize = (size) => {
    let rgba;
    if (size <= 32 && favSrc) rgba = resizeRgba(favSrc, size);
    else if (logoSrc) rgba = resizeRgba(logoSrc, size);
    else rgba = renderStarterCrestRgba(size);
    return encodePngRgba(size, size, rgba);
  };

  const pngBySize = new Map();
  for (const size of DESKTOP_PNG_SIZES) {
    const png = renderForSize(size);
    pngBySize.set(size, png);
    fs.writeFileSync(path.join(brandDir, `default${size}.png`), png);
  }

  // Windows Start Menu VisualElements tiles
  const visualDir = path.join(brandDir, "VisualElements");
  fs.mkdirSync(visualDir, { recursive: true });
  for (const [filename, size] of VISUAL_ELEMENT_SIZES) {
    fs.writeFileSync(path.join(visualDir, filename), renderForSize(size));
  }

  // Multi-resolution Windows ICOs & classic Favicon ICO
  const mainIco = buildIcoBuffer(ICO_SIZES.map((size) => ({ size, png: pngBySize.get(size) })));
  for (const icoName of ["homura.ico", "document.ico", "firefox.ico"]) {
    fs.writeFileSync(path.join(brandDir, icoName), mainIco);
  }
  const faviconIco = buildIcoBuffer(FAVICON_SIZES.map((size) => ({ size, png: pngBySize.get(size) })));
  fs.writeFileSync(path.join(brandDir, "favicon.ico"), faviconIco);

  // Android GeckoView launcher mipmap icons for future mobile release
  for (const [bucket, size] of ANDROID_MIPMAPS) {
    const dir = path.join(brandDir, "android", bucket);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "ic_launcher.png"), renderForSize(size));
  }

  return {
    sizes: DESKTOP_PNG_SIZES,
    androidBuckets: ANDROID_MIPMAPS.map(([b]) => b),
    usedCustomLogo: Boolean(logoSrc),
    usedCustomFavicon: Boolean(favSrc),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const result = buildAllIcons();
  console.log(
    `[homura-icons] Built desktop PNGs (${result.sizes.join(", ")}), VisualElements, ` +
      `homura.ico/document.ico/firefox.ico/favicon.ico, and Android mipmaps ` +
      `(customLogo=${result.usedCustomLogo}, customFavicon=${result.usedCustomFavicon})`
  );
}
