/**
 * nss-pbe.mjs — Pure ESM ASN.1 DER decoder + PKCS#5 v2 (PBKDF2-HMAC + AES-256-CBC)
 * + FIPS 46-3 3DES-CBC decryptor for Gecko key4.db + logins.json password migration.
 */

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder("utf-8", { fatal: false });

export function base64ToBytes(b64) {
  const clean = String(b64 || "").replace(/\s+/g, "");
  if (!clean) return new Uint8Array(0);
  const bin = atob(clean);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

export function concatBytes(...arrays) {
  let total = 0;
  for (const a of arrays) total += a.length;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const a of arrays) {
    out.set(a, pos);
    pos += a.length;
  }
  return out;
}

export function parseDerTlv(bytes, offset = 0) {
  if (!(bytes instanceof Uint8Array)) bytes = new Uint8Array(bytes);
  if (offset >= bytes.length) throw new Error("DER EOF");
  const tag = bytes[offset];
  let idx = offset + 1;
  if (idx >= bytes.length) throw new Error("DER length EOF");
  let len = bytes[idx++];
  if (len & 0x80) {
    const count = len & 0x7f;
    if (count === 0 || count > 4 || idx + count > bytes.length) {
      throw new Error("Invalid DER length");
    }
    len = 0;
    for (let i = 0; i < count; i++) {
      len = (len << 8) | bytes[idx++];
    }
  }
  const valueStart = idx;
  const valueEnd = idx + len;
  if (valueEnd > bytes.length) throw new Error("DER truncated value");

  const constructed = (tag & 0x20) !== 0;
  let children = null;
  if (constructed) {
    children = [];
    let cPos = valueStart;
    while (cPos < valueEnd) {
      const child = parseDerTlv(bytes, cPos);
      children.push(child);
      cPos = child.rawEnd;
    }
  }

  return {
    tag,
    constructed,
    rawStart: offset,
    rawEnd: valueEnd,
    valueStart,
    valueEnd,
    raw: bytes.subarray(offset, valueEnd),
    value: bytes.subarray(valueStart, valueEnd),
    children,
  };
}

export function decodeAsn1Oid(bytes) {
  if (!bytes?.length) return "";
  const first = bytes[0];
  const parts = [Math.floor(first / 40), first % 40];
  let val = 0;
  for (let i = 1; i < bytes.length; i++) {
    const b = bytes[i];
    val = (val << 7) | (b & 0x7f);
    if ((b & 0x80) === 0) {
      parts.push(val);
      val = 0;
    }
  }
  return parts.join(".");
}

export function decodeAsn1Int(bytes) {
  let n = 0;
  for (let i = 0; i < bytes.length; i++) {
    n = n * 256 + bytes[i];
  }
  return n;
}

// =========================================================================
// FIPS 46-3 DES / 3DES-EDE-CBC (Decryption for logins.json records)
// =========================================================================
const IP = [
  58, 50, 42, 34, 26, 18, 10, 2, 60, 52, 44, 36, 28, 20, 12, 4,
  62, 54, 46, 38, 30, 22, 14, 6, 64, 56, 48, 40, 32, 24, 16, 8,
  57, 49, 41, 33, 25, 17, 9, 1, 59, 51, 43, 35, 27, 19, 11, 3,
  61, 53, 45, 37, 29, 21, 13, 5, 63, 55, 47, 39, 31, 23, 15, 7,
];
const FP = [
  40, 8, 48, 16, 56, 24, 64, 32, 39, 7, 47, 15, 55, 23, 63, 31,
  38, 6, 46, 14, 54, 22, 62, 30, 37, 5, 45, 13, 53, 21, 61, 29,
  36, 4, 44, 12, 52, 20, 60, 28, 35, 3, 43, 11, 51, 19, 59, 27,
  34, 2, 42, 10, 50, 18, 58, 26, 33, 1, 41, 9, 49, 17, 57, 25,
];
const E_TBL = [
  32, 1, 2, 3, 4, 5, 4, 5, 6, 7, 8, 9, 8, 9, 10, 11, 12, 13, 12, 13, 14, 15, 16, 17,
  16, 17, 18, 19, 20, 21, 20, 21, 22, 23, 24, 25, 24, 25, 26, 27, 28, 29, 28, 29, 30, 31, 32, 1,
];
const P_TBL = [
  16, 7, 20, 21, 29, 12, 28, 17, 1, 15, 23, 26, 5, 18, 31, 10,
  2, 8, 24, 14, 32, 27, 3, 9, 19, 13, 30, 6, 22, 11, 4, 25,
];
const PC1 = [
  57, 49, 41, 33, 25, 17, 9, 1, 58, 50, 42, 34, 26, 18,
  10, 2, 59, 51, 43, 35, 27, 19, 11, 3, 60, 52, 44, 36,
  63, 55, 47, 39, 31, 23, 15, 7, 62, 54, 46, 38, 30, 22,
  14, 6, 61, 53, 45, 37, 29, 21, 13, 5, 28, 20, 12, 4,
];
const PC2 = [
  14, 17, 11, 24, 1, 5, 3, 28, 15, 6, 21, 10, 23, 19, 12, 4,
  26, 8, 16, 7, 27, 20, 13, 2, 41, 52, 31, 37, 47, 55, 30, 40,
  51, 45, 33, 48, 44, 49, 39, 56, 34, 53, 46, 42, 50, 36, 29, 32,
];
const SHIFTS = [1, 1, 2, 2, 2, 2, 2, 2, 1, 2, 2, 2, 2, 2, 2, 1];
const SBOX = [
  [14,4,13,1,2,15,11,8,3,10,6,12,5,9,0,7,0,15,7,4,14,2,13,1,10,6,12,11,9,5,3,8,4,1,14,8,13,6,2,11,15,12,9,7,3,10,5,0,15,12,8,2,4,9,1,7,5,11,3,14,10,0,6,13],
  [15,1,8,14,6,11,3,4,9,7,2,13,12,0,5,10,3,13,4,7,15,2,8,14,12,0,1,10,6,9,11,5,0,14,7,11,10,4,13,1,5,8,12,6,9,3,2,15,13,8,10,1,3,15,4,2,11,6,7,12,0,5,14,9],
  [10,0,9,14,6,3,15,5,1,13,12,7,11,4,2,8,13,7,0,9,3,4,6,10,2,8,5,14,12,11,15,1,13,6,4,9,8,15,3,0,11,1,2,12,5,10,14,7,1,10,13,0,6,9,8,7,4,15,14,3,11,5,2,12],
  [7,13,14,3,0,6,9,10,1,2,8,5,11,12,4,15,13,8,11,5,6,15,0,3,4,7,2,12,1,10,14,9,10,6,9,0,12,11,7,13,15,1,3,14,5,2,8,4,3,15,0,6,10,1,13,8,9,4,5,11,12,7,2,14],
  [2,12,4,1,7,10,11,6,8,5,3,15,13,0,14,9,14,11,2,12,4,7,13,1,5,0,15,10,3,9,8,6,4,2,1,11,10,13,7,8,15,9,12,5,6,3,0,14,11,8,12,7,1,14,2,13,6,15,0,9,10,4,5,3],
  [12,1,10,15,9,2,6,8,0,13,3,4,14,7,5,11,10,15,4,2,7,12,9,5,6,1,13,14,0,11,3,8,9,14,15,5,2,8,12,3,7,0,4,10,1,13,11,6,4,3,2,12,9,5,15,10,11,14,1,7,6,0,8,13],
  [4,11,2,14,15,0,8,13,3,12,9,7,5,10,6,1,13,0,11,7,4,9,1,10,14,3,5,12,2,15,8,6,1,4,11,13,12,3,7,14,10,15,6,8,0,5,9,2,6,11,13,8,1,4,10,7,9,5,0,15,14,2,3,12],
  [13,2,8,4,6,15,11,1,10,9,3,14,5,0,12,7,1,15,13,8,10,3,7,4,12,5,6,11,0,14,9,2,7,11,4,1,9,12,14,2,0,6,10,13,15,3,5,8,2,1,14,7,4,10,8,13,15,12,9,0,3,5,6,11],
];

function getBit(bytes, pos1Based) {
  const idx = pos1Based - 1;
  return (bytes[idx >> 3] >>> (7 - (idx & 7))) & 1;
}

function setBit(bytes, pos1Based, bit) {
  const idx = pos1Based - 1;
  const mask = 1 << (7 - (idx & 7));
  if (bit) bytes[idx >> 3] |= mask;
  else bytes[idx >> 3] &= ~mask;
}

function permuteBytes(input, table) {
  const out = new Uint8Array(Math.ceil(table.length / 8));
  for (let i = 0; i < table.length; i++) {
    setBit(out, i + 1, getBit(input, table[i]));
  }
  return out;
}

function generateDesSubkeys(key8) {
  const k56 = permuteBytes(key8, PC1);
  let c = ((k56[0] << 20) | (k56[1] << 12) | (k56[2] << 4) | (k56[3] >>> 4)) >>> 0;
  let d = (((k56[3] & 0x0f) << 24) | (k56[4] << 16) | (k56[5] << 8) | k56[6]) >>> 0;
  const subkeys = [];
  for (let r = 0; r < 16; r++) {
    const s = SHIFTS[r];
    c = (((c << s) | (c >>> (28 - s))) & 0x0fffffff) >>> 0;
    d = (((d << s) | (d >>> (28 - s))) & 0x0fffffff) >>> 0;
    const cd = new Uint8Array(7);
    cd[0] = (c >>> 20) & 0xff;
    cd[1] = (c >>> 12) & 0xff;
    cd[2] = (c >>> 4) & 0xff;
    cd[3] = ((c & 0x0f) << 4) | ((d >>> 24) & 0x0f);
    cd[4] = (d >>> 16) & 0xff;
    cd[5] = (d >>> 8) & 0xff;
    cd[6] = d & 0xff;
    subkeys.push(permuteBytes(cd, PC2));
  }
  return subkeys;
}

function desFeistel(rBytes, rk6) {
  const exp = permuteBytes(rBytes, E_TBL);
  const sOut = new Uint8Array(4);
  for (let b = 0; b < 8; b++) {
    // Extract 6 bits for S-box b
    let x = 0;
    for (let k = 0; k < 6; k++) {
      const bitPos = b * 6 + k + 1;
      const bit = getBit(exp, bitPos) ^ getBit(rk6, bitPos);
      x = (x << 1) | bit;
    }
    const row = ((x & 0x20) >>> 4) | (x & 0x01);
    const col = (x >>> 1) & 0x0f;
    const val = SBOX[b][row * 16 + col];
    if ((b & 1) === 0) sOut[b >> 1] = val << 4;
    else sOut[b >> 1] |= val;
  }
  return permuteBytes(sOut, P_TBL);
}

function desCryptBlock(block8, subkeys, decrypt = false) {
  const p = permuteBytes(block8, IP);
  let L = p.slice(0, 4);
  let R = p.slice(4, 8);
  for (let round = 0; round < 16; round++) {
    const rk = subkeys[decrypt ? 15 - round : round];
    const f = desFeistel(R, rk);
    const nextR = new Uint8Array(4);
    for (let i = 0; i < 4; i++) nextR[i] = L[i] ^ f[i];
    L = R;
    R = nextR;
  }
  const preOut = concatBytes(R, L);
  return permuteBytes(preOut, FP);
}

export function decrypt3DesCbc(key24, iv8, ciphertext) {
  if (key24.length !== 24 || iv8.length !== 8 || ciphertext.length % 8 !== 0 || ciphertext.length === 0) {
    throw new Error("Invalid 3DES-CBC parameters");
  }
  const k1 = generateDesSubkeys(key24.subarray(0, 8));
  const k2 = generateDesSubkeys(key24.subarray(8, 16));
  const k3 = generateDesSubkeys(key24.subarray(16, 24));

  const out = new Uint8Array(ciphertext.length);
  let prev = iv8;
  for (let off = 0; off < ciphertext.length; off += 8) {
    const blk = ciphertext.subarray(off, off + 8);
    // 3DES decrypt = D(k1, E(k2, D(k3, blk)))
    const s1 = desCryptBlock(blk, k3, true);
    const s2 = desCryptBlock(s1, k2, false);
    const plain = desCryptBlock(s2, k1, true);
    for (let i = 0; i < 8; i++) out[off + i] = plain[i] ^ prev[i];
    prev = blk;
  }

  // PKCS#7 unpad
  const pad = out[out.length - 1];
  if (pad < 1 || pad > 8 || pad > out.length) {
    throw new Error("Invalid PKCS#7 padding in 3DES plaintext");
  }
  for (let i = out.length - pad; i < out.length; i++) {
    if (out[i] !== pad) throw new Error("Corrupt PKCS#7 padding");
  }
  return out.subarray(0, out.length - pad);
}

const OID_PBES2 = "1.2.840.113549.1.5.13";
const OID_PBKDF2 = "1.2.840.113549.1.5.12";
const OID_HMAC_SHA256 = "1.2.840.113549.2.9";
const OID_HMAC_SHA1 = "1.2.840.113549.2.7";
const OID_HMAC_SHA512 = "1.2.840.113549.2.11";
const OID_AES256_CBC = "2.16.840.1.101.3.4.1.42";
const OID_AES128_CBC = "2.16.840.1.101.3.4.1.2";
const OID_DES_EDE3_CBC = "1.2.840.113549.3.7";

export async function decryptNssPbes2Blob(blobBytes, globalSaltBytes, masterPassword = "") {
  const seq = parseDerTlv(blobBytes);
  const algId = seq.children?.[0];
  const cipherTlv = seq.children?.[1];
  if (!algId || !cipherTlv) throw new Error("Malformed NSS EncryptedDataInfo");

  const outerOid = decodeAsn1Oid(algId.children?.[0]?.value);
  if (outerOid !== OID_PBES2) {
    throw new Error(`Unsupported key4 PBE OID: ${outerOid}`);
  }

  const pbes2Params = algId.children?.[1];
  const kdf = pbes2Params?.children?.[0];
  const enc = pbes2Params?.children?.[1];
  if (decodeAsn1Oid(kdf?.children?.[0]?.value) !== OID_PBKDF2) {
    throw new Error("Unsupported PBES2 KDF (expected PBKDF2)");
  }

  const kdfParams = kdf.children?.[1]?.children || [];
  const entrySalt = kdfParams[0]?.value;
  const iterations = decodeAsn1Int(kdfParams[1]?.value || new Uint8Array([1]));

  let keyLength = 32;
  let prfOid = OID_HMAC_SHA1;
  for (let i = 2; i < kdfParams.length; i++) {
    const p = kdfParams[i];
    if (p.tag === 0x02) keyLength = decodeAsn1Int(p.value) || 32;
    else if (p.tag === 0x30) prfOid = decodeAsn1Oid(p.children?.[0]?.value) || OID_HMAC_SHA256;
  }

  const encOid = decodeAsn1Oid(enc?.children?.[0]?.value);
  const ivTlv = enc?.children?.[1];
  let ivBytes = ivTlv?.value || new Uint8Array(0);
  // NSS nsspkcs5_SetIVParam stores a 16-byte OCTET STRING whose payload starts with [0x04, 0x0e, ...14 bytes]
  // OR raw 14 bytes depending on parser layer; handle both cleanly!
  if (ivBytes.length === 14 && ivTlv?.raw?.length === 16) {
    ivBytes = ivTlv.raw;
  } else if (ivBytes.length === 14) {
    ivBytes = concatBytes(new Uint8Array([0x04, 0x0e]), ivBytes);
  }
  if (ivBytes.length !== 16) {
    throw new Error(`Unexpected AES-CBC IV length: ${ivBytes.length}`);
  }
  if (encOid !== OID_AES256_CBC && encOid !== OID_AES128_CBC) {
    throw new Error(`Unsupported encryption scheme: ${encOid}`);
  }
  const bitLen = encOid === OID_AES128_CBC ? 128 : Math.max(keyLength * 8, 256);

  const pwBytes = textEncoder.encode(String(masterPassword || ""));
  const combined = concatBytes(new Uint8Array(globalSaltBytes || []), pwBytes);
  const sha1Key = await crypto.subtle.digest("SHA-1", combined);

  const baseKey = await crypto.subtle.importKey("raw", sha1Key, "PBKDF2", false, ["deriveKey"]);
  const hashAlg =
    prfOid === OID_HMAC_SHA512
      ? "SHA-512"
      : prfOid === OID_HMAC_SHA1
        ? "SHA-1"
        : "SHA-256";

  const aesKey = await crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: entrySalt, iterations, hash: hashAlg },
    baseKey,
    { name: "AES-CBC", length: bitLen },
    false,
    ["decrypt"]
  );

  const plainBuf = await crypto.subtle.decrypt(
    { name: "AES-CBC", iv: ivBytes },
    aesKey,
    cipherTlv.value
  );
  return new Uint8Array(plainBuf);
}

export async function unlockNssMasterKeys({
  globalSaltBytes,
  passwordCheckBlob,
  a11Blobs = [],
  masterPassword = "",
}) {
  if (!globalSaltBytes?.length || !passwordCheckBlob?.length || !a11Blobs?.length) {
    return { ok: false, reason: "missing-keydb" };
  }
  try {
    const checkBytes = await decryptNssPbes2Blob(passwordCheckBlob, globalSaltBytes, masterPassword);
    if (textDecoder.decode(checkBytes) !== "password-check") {
      return { ok: false, lockedByPrimaryPassword: true, reason: "primary-password" };
    }
    const desKeys = [];
    const aesKeys = [];
    for (const blob of a11Blobs) {
      if (!blob?.length) continue;
      try {
        const raw = await decryptNssPbes2Blob(blob, globalSaltBytes, masterPassword);
        if (raw.length === 24) {
          desKeys.push(raw);
        } else if (raw.length === 32) {
          const cryptoKey = await crypto.subtle.importKey("raw", raw, "AES-CBC", false, ["decrypt"]);
          aesKeys.push({ raw, cryptoKey });
        }
      } catch {
        // Ignore unrelated private key entries
      }
    }
    if (!desKeys.length && !aesKeys.length) {
      return { ok: false, reason: "no-usable-master-key" };
    }
    return {
      ok: true,
      key24: desKeys[0] || null,
      desKeys,
      aesKeys,
    };
  } catch {
    return { ok: false, lockedByPrimaryPassword: true, reason: "primary-password" };
  }
}

export async function unlockNssMasterKey({
  globalSaltBytes,
  passwordCheckBlob,
  a11Blob,
  masterPassword = "",
}) {
  const res = await unlockNssMasterKeys({
    globalSaltBytes,
    passwordCheckBlob,
    a11Blobs: a11Blob ? [a11Blob] : [],
    masterPassword,
  });
  if (!res.ok) return res;
  if (!res.key24) {
    return { ok: false, reason: `unexpected-key-len-${res.aesKeys?.[0]?.raw?.length || 0}` };
  }
  return res;
}

export async function decryptNssLoginField(base64Cipher, keysOrKey24) {
  const bytes = base64ToBytes(base64Cipher);
  const seq = parseDerTlv(bytes);
  // SEQUENCE { keyId (OCTET STRING), algId SEQUENCE { oid, iv OCTET STRING }, ciphertext (OCTET STRING) }
  const algId = seq.children?.[1];
  const cipherTlv = seq.children?.[2];
  const algOid = decodeAsn1Oid(algId?.children?.[0]?.value);
  const ivTlv = algId?.children?.[1];
  let iv = ivTlv?.value;
  if (!iv || !cipherTlv?.value) {
    throw new Error("Malformed login ASN.1 payload");
  }

  const desKeys =
    keysOrKey24 instanceof Uint8Array
      ? [keysOrKey24]
      : Array.isArray(keysOrKey24?.desKeys)
        ? keysOrKey24.desKeys
        : keysOrKey24?.key24
          ? [keysOrKey24.key24]
          : [];
  const aesKeys = Array.isArray(keysOrKey24?.aesKeys) ? keysOrKey24.aesKeys : [];

  if (algOid === OID_DES_EDE3_CBC) {
    if (iv.length !== 8) throw new Error(`Invalid 3DES IV length: ${iv.length}`);
    for (const k24 of desKeys) {
      try {
        const plainBytes = decrypt3DesCbc(k24, iv, cipherTlv.value);
        return textDecoder.decode(plainBytes);
      } catch {
        // Try next 24-byte key
      }
    }
    throw new Error("3DES login decryption failed");
  }

  if (algOid === OID_AES256_CBC) {
    if (iv.length === 14 && ivTlv?.raw?.length === 16) iv = ivTlv.raw;
    if (iv.length !== 16) throw new Error(`Invalid AES-256-CBC IV length: ${iv.length}`);
    for (const entry of aesKeys) {
      try {
        const cKey =
          entry.cryptoKey ||
          (await crypto.subtle.importKey("raw", entry, "AES-CBC", false, ["decrypt"]));
        const plainBuf = await crypto.subtle.decrypt(
          { name: "AES-CBC", iv },
          cKey,
          cipherTlv.value
        );
        return textDecoder.decode(new Uint8Array(plainBuf));
      } catch {
        // Wrong 32-byte key or corrupt padding; try next candidate
      }
    }
    throw new Error("AES-256-CBC login decryption failed");
  }

  throw new Error(`Unsupported login ciphertext algorithm: ${algOid}`);
}
