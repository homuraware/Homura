/**
 * Pure WebCrypto PBKDF2-SHA256 + AES-GCM-256 helpers for encrypted
 * `.homura-backup` snapshots (bookmarks, saved logins, themes, workspaces, settings).
 */

export const BACKUP_FORMAT_TAG = "homura-backup";
export const BACKUP_PBKDF2_ITERATIONS = 250000;

function bytesToBase64(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function base64ToBytes(b64) {
  const bin = atob(String(b64 || "").trim());
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

async function deriveAesKey(passphrase, salt, usages) {
  const enc = new TextEncoder();
  const baseKey = await globalThis.crypto.subtle.importKey(
    "raw",
    enc.encode(String(passphrase || "")),
    { name: "PBKDF2" },
    false,
    ["deriveKey"]
  );
  return globalThis.crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt,
      iterations: BACKUP_PBKDF2_ITERATIONS,
      hash: "SHA-256",
    },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    usages
  );
}

export function isEncryptedBackupEnvelope(obj) {
  return Boolean(
    obj &&
      typeof obj === "object" &&
      obj.format === BACKUP_FORMAT_TAG &&
      obj.encrypted === true &&
      obj.ciphertextB64 &&
      obj.ivB64 &&
      obj.saltB64
  );
}

/**
 * Serialize a Homura backup bundle. When a non-empty `passphrase` is provided,
 * encrypts the payload cleanly using PBKDF2-SHA256 + AES-GCM-256.
 * @param {Record<string, any>} bundleObj
 * @param {string} [passphrase]
 */
export async function encryptBackupBundle(bundleObj, passphrase = "") {
  const pass = String(passphrase || "").trim();
  if (!pass) {
    return {
      format: BACKUP_FORMAT_TAG,
      version: 2,
      encrypted: false,
      ...(bundleObj || {}),
    };
  }

  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(pass, salt, ["encrypt"]);
  const plaintext = new TextEncoder().encode(JSON.stringify(bundleObj || {}));
  const cipherBuf = await globalThis.crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    plaintext
  );

  return {
    format: BACKUP_FORMAT_TAG,
    version: 2,
    encrypted: true,
    kdf: "PBKDF2-SHA256",
    iterations: BACKUP_PBKDF2_ITERATIONS,
    cipher: "AES-GCM-256",
    exportedAt: bundleObj?.exportedAt || new Date().toISOString(),
    saltB64: bytesToBase64(salt),
    ivB64: bytesToBase64(iv),
    ciphertextB64: bytesToBase64(new Uint8Array(cipherBuf)),
  };
}

/**
 * Parse and decrypt an encrypted or plaintext `.homura-backup` / `.json` bundle.
 * @param {string|Record<string, any>} rawInput
 * @param {string} [passphrase]
 */
export async function decryptBackupBundle(rawInput, passphrase = "") {
  const obj = typeof rawInput === "string" ? JSON.parse(rawInput) : rawInput;
  if (!obj || typeof obj !== "object") {
    throw new Error("Backup file must contain a valid JSON object.");
  }
  if (!isEncryptedBackupEnvelope(obj)) {
    return obj;
  }

  const pass = String(passphrase || "").trim();
  if (!pass) {
    throw new Error("Backup passphrase is required to unlock this encrypted .homura-backup.");
  }

  const salt = base64ToBytes(obj.saltB64);
  const iv = base64ToBytes(obj.ivB64);
  const ciphertext = base64ToBytes(obj.ciphertextB64);
  const iterations = Math.max(10000, Number(obj.iterations) || BACKUP_PBKDF2_ITERATIONS);

  const enc = new TextEncoder();
  const baseKey = await globalThis.crypto.subtle.importKey(
    "raw",
    enc.encode(pass),
    { name: "PBKDF2" },
    false,
    ["deriveKey"]
  );
  const key = await globalThis.crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations, hash: "SHA-256" },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["decrypt"]
  );

  let plainBuf;
  try {
    plainBuf = await globalThis.crypto.subtle.decrypt(
      { name: "AES-GCM", iv },
      key,
      ciphertext
    );
  } catch {
    throw new Error("Incorrect backup passphrase or corrupted encrypted backup.");
  }

  const decoded = new TextDecoder().decode(new Uint8Array(plainBuf));
  return JSON.parse(decoded);
}
