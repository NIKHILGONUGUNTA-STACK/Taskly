/**
 * Browser-side Zero-Knowledge E2EE utilities (Web Crypto API + IndexedDB).
 * - Identity keys: ECDH P-256
 * - Message cipher: AES-256-GCM derived via ECDH -> HKDF-SHA256
 * - Recovery backup: PBKDF2-SHA256 (600,000 iterations) + random salt + AES-256-GCM
 * Private keys never leave the browser in plaintext.
 */

import type { E2EEBackupBundleDTO } from "@taskly/shared";

const DB_NAME = "taskly_e2ee_v1";
const STORE_NAME = "identity_keys";
const DM_INFO_BYTES = new TextEncoder().encode("taskly-dm-e2ee-v1");
export const E2EE_DM_ALGO = "ECDH-P256/HKDF/AES-256-GCM";
export const BACKUP_ITERATIONS = 600000;
export const BACKUP_ALGO = "PBKDF2-SHA256/AES-256-GCM";

export interface LocalIdentityKey {
  userId: string;
  keyVersion: number;
  fingerprint: string;
  publicKeyJwk: JsonWebKey;
  privateKey: CryptoKey;
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "userId" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Could not open IndexedDB"));
  });
}

export async function saveLocalKey(record: LocalIdentityKey): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Could not save E2EE key locally"));
  });
  db.close();
}

export async function loadLocalKey(userId: string): Promise<LocalIdentityKey | null> {
  const db = await openDb();
  const res = await new Promise<LocalIdentityKey | null>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const req = tx.objectStore(STORE_NAME).get(userId);
    req.onsuccess = () => resolve((req.result as LocalIdentityKey) ?? null);
    req.onerror = () => reject(req.error ?? new Error("Could not read local E2EE key"));
  });
  db.close();
  return res;
}

export async function deleteLocalKey(userId: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).delete(userId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Could not delete local E2EE key"));
  });
  db.close();
}

export function makePairKey(a: string, b: string): string {
  return [a, b].sort().join(":");
}

export async function computeFingerprint(jwk: JsonWebKey): Promise<string> {
  const canonical = `${jwk.x || ""}.${jwk.y || ""}`;
  const digest = new Uint8Array(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical))
  );
  const hex = Array.from(digest.slice(0, 12))
    .map((b) => b.toString(16).padStart(2, "0").toUpperCase())
    .join("");
  return hex.match(/.{1,4}/g)?.join("-") ?? hex;
}

export async function generateIdentityKeypair(): Promise<{
  publicKeyJwk: JsonWebKey;
  privateKey: CryptoKey;
  fingerprint: string;
}> {
  const pair = await crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveBits"]
  );
  const rawPub = await crypto.subtle.exportKey("jwk", pair.publicKey);
  const publicKeyJwk: JsonWebKey = {
    kty: rawPub.kty,
    crv: rawPub.crv,
    x: rawPub.x,
    y: rawPub.y,
    ext: true,
  };
  const fingerprint = await computeFingerprint(publicKeyJwk);
  return { publicKeyJwk, privateKey: pair.privateKey, fingerprint };
}

export function generateRecoveryPassphrase(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const rand = new Uint8Array(24);
  crypto.getRandomValues(rand);
  let out = "";
  for (let i = 0; i < rand.length; i++) {
    if (i > 0 && i % 4 === 0) out += "-";
    out += alphabet[rand[i] % alphabet.length];
  }
  return out;
}

async function deriveBackupAesKey(
  passphrase: string,
  salt: Uint8Array,
  iterations: number
): Promise<CryptoKey> {
  const baseKey = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: salt as BufferSource,
      iterations,
      hash: "SHA-256",
    },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

export async function wrapPrivateKeyBackup(
  userId: string,
  privateKey: CryptoKey,
  passphrase: string
): Promise<{
  encryptedPrivateKey: string;
  backupSalt: string;
  backupIv: string;
  backupIterations: number;
  backupAlgorithm: string;
}> {
  const salt = new Uint8Array(16);
  const iv = new Uint8Array(12);
  crypto.getRandomValues(salt);
  crypto.getRandomValues(iv);

  const pkcs8 = new Uint8Array(await crypto.subtle.exportKey("pkcs8", privateKey));
  const aesKey = await deriveBackupAesKey(passphrase, salt, BACKUP_ITERATIONS);
  const aad = new TextEncoder().encode(`taskly-e2ee-backup-v1:${userId}`);

  const cipherBuf = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: iv as BufferSource, additionalData: aad },
    aesKey,
    pkcs8 as BufferSource
  );
  // Clear plaintext PKCS8 bytes from memory immediately
  pkcs8.fill(0);

  return {
    encryptedPrivateKey: bytesToBase64(new Uint8Array(cipherBuf)),
    backupSalt: bytesToBase64(salt),
    backupIv: bytesToBase64(iv),
    backupIterations: BACKUP_ITERATIONS,
    backupAlgorithm: BACKUP_ALGO,
  };
}

export async function unwrapPrivateKeyBackup(
  userId: string,
  bundle: E2EEBackupBundleDTO,
  passphrase: string
): Promise<LocalIdentityKey> {
  const salt = base64ToBytes(bundle.backupSalt);
  const iv = base64ToBytes(bundle.backupIv);
  const cipher = base64ToBytes(bundle.encryptedPrivateKey);
  const aesKey = await deriveBackupAesKey(passphrase, salt, bundle.backupIterations);
  const aad = new TextEncoder().encode(`taskly-e2ee-backup-v1:${userId}`);

  let pkcs8Buf: ArrayBuffer;
  try {
    pkcs8Buf = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: iv as BufferSource, additionalData: aad },
      aesKey,
      cipher as BufferSource
    );
  } catch {
    throw new Error("Wrong recovery passphrase or corrupted backup.");
  }

  const pkcs8Bytes = new Uint8Array(pkcs8Buf);
  const privateKey = await crypto.subtle.importKey(
    "pkcs8",
    pkcs8Bytes as BufferSource,
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveBits"]
  );
  pkcs8Bytes.fill(0);

  const fingerprint = await computeFingerprint(bundle.publicKeyJwk);
  return {
    userId,
    keyVersion: bundle.keyVersion,
    fingerprint,
    publicKeyJwk: bundle.publicKeyJwk,
    privateKey,
  };
}

export async function deriveDmAesKey(
  myPrivateKey: CryptoKey,
  peerPublicKeyJwk: JsonWebKey,
  scopeId: string
): Promise<CryptoKey> {
  const peerPub = await crypto.subtle.importKey(
    "jwk",
    {
      kty: "EC",
      crv: "P-256",
      x: peerPublicKeyJwk.x,
      y: peerPublicKeyJwk.y,
      ext: true,
    },
    { name: "ECDH", namedCurve: "P-256" },
    false,
    []
  );

  const sharedBits = await crypto.subtle.deriveBits(
    { name: "ECDH", public: peerPub },
    myPrivateKey,
    256
  );

  const hkdfKey = await crypto.subtle.importKey("raw", sharedBits, "HKDF", false, [
    "deriveKey",
  ]);
  const saltDigest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(scopeId)
  );

  return crypto.subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: saltDigest,
      info: DM_INFO_BYTES,
    },
    hkdfKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

export async function encryptMessage(
  aesKey: CryptoKey,
  plaintext: string,
  scopeId: string
): Promise<{
  body: string;
  isEncrypted: true;
  encryptionAlgo: string;
  encryptionIv: string;
}> {
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const aad = new TextEncoder().encode(`taskly-e2ee-v1:${scopeId}`);
  const plainBytes = new TextEncoder().encode(plaintext);

  const cipherBuf = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: iv as BufferSource, additionalData: aad },
    aesKey,
    plainBytes
  );
  return {
    body: bytesToBase64(new Uint8Array(cipherBuf)),
    isEncrypted: true,
    encryptionAlgo: E2EE_DM_ALGO,
    encryptionIv: bytesToBase64(iv),
  };
}

export async function decryptMessage(
  aesKey: CryptoKey,
  ciphertextB64: string,
  ivB64: string,
  scopeId: string
): Promise<string> {
  const iv = base64ToBytes(ivB64);
  const cipher = base64ToBytes(ciphertextB64);
  const aad = new TextEncoder().encode(`taskly-e2ee-v1:${scopeId}`);
  const plainBuf = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: iv as BufferSource, additionalData: aad },
    aesKey,
    cipher as BufferSource
  );
  return new TextDecoder().decode(plainBuf);
}

// ============================================================
// Group Channel E2EE (Random AES-256-GCM Content Key + ECDH Key Envelopes)
// ============================================================

export const E2EE_CHANNEL_ALGO = "CH-AES-256-GCM/ECDH-P256";
const CHANNEL_WRAP_INFO_BYTES = new TextEncoder().encode("taskly-channel-envelope-v1");

export async function generateChannelKey(): Promise<CryptoKey> {
  return crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, [
    "encrypt",
    "decrypt",
  ]);
}

async function deriveChannelWrapKey(
  myPrivateKey: CryptoKey,
  peerPublicKeyJwk: JsonWebKey,
  channelId: string,
  keyEpoch: number
): Promise<CryptoKey> {
  const peerPub = await crypto.subtle.importKey(
    "jwk",
    {
      kty: "EC",
      crv: "P-256",
      x: peerPublicKeyJwk.x,
      y: peerPublicKeyJwk.y,
      ext: true,
    },
    { name: "ECDH", namedCurve: "P-256" },
    false,
    []
  );
  const sharedBits = await crypto.subtle.deriveBits(
    { name: "ECDH", public: peerPub },
    myPrivateKey,
    256
  );
  const hkdfKey = await crypto.subtle.importKey("raw", sharedBits, "HKDF", false, [
    "deriveKey",
  ]);
  const saltDigest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`${channelId}:epoch:${keyEpoch}`)
  );
  return crypto.subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: saltDigest,
      info: CHANNEL_WRAP_INFO_BYTES,
    },
    hkdfKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

export async function wrapChannelKeyForMember(
  channelKey: CryptoKey,
  myPrivateKey: CryptoKey,
  recipientPubJwk: JsonWebKey,
  channelId: string,
  keyEpoch: number
): Promise<{ wrappedKey: string; wrapIv: string }> {
  const rawCk = new Uint8Array(await crypto.subtle.exportKey("raw", channelKey));
  const kek = await deriveChannelWrapKey(
    myPrivateKey,
    recipientPubJwk,
    channelId,
    keyEpoch
  );
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const aad = new TextEncoder().encode(`taskly-ch-wrap-v1:${channelId}:${keyEpoch}`);
  const wrapped = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: iv as BufferSource, additionalData: aad },
    kek,
    rawCk
  );
  rawCk.fill(0);
  return {
    wrappedKey: bytesToBase64(new Uint8Array(wrapped)),
    wrapIv: bytesToBase64(iv),
  };
}

export async function unwrapChannelKeyFromSender(
  wrappedKeyB64: string,
  wrapIvB64: string,
  myPrivateKey: CryptoKey,
  senderPubJwk: JsonWebKey,
  channelId: string,
  keyEpoch: number
): Promise<CryptoKey> {
  const kek = await deriveChannelWrapKey(
    myPrivateKey,
    senderPubJwk,
    channelId,
    keyEpoch
  );
  const iv = base64ToBytes(wrapIvB64);
  const wrapped = base64ToBytes(wrappedKeyB64);
  const aad = new TextEncoder().encode(`taskly-ch-wrap-v1:${channelId}:${keyEpoch}`);
  const rawBuf = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: iv as BufferSource, additionalData: aad },
    kek,
    wrapped as BufferSource
  );
  const rawBytes = new Uint8Array(rawBuf);
  const ck = await crypto.subtle.importKey(
    "raw",
    rawBytes as BufferSource,
    { name: "AES-GCM", length: 256 },
    true,
    ["encrypt", "decrypt"]
  );
  rawBytes.fill(0);
  return ck;
}

export async function encryptChannelMessage(
  channelKey: CryptoKey,
  plaintext: string,
  channelId: string,
  keyEpoch: number
): Promise<{
  body: string;
  isEncrypted: true;
  encryptionAlgo: string;
  encryptionIv: string;
  senderKeyVersion: number;
}> {
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const aad = new TextEncoder().encode(`taskly-ch-e2ee-v1:${channelId}:${keyEpoch}`);
  const plainBytes = new TextEncoder().encode(plaintext);
  const cipherBuf = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: iv as BufferSource, additionalData: aad },
    channelKey,
    plainBytes
  );
  return {
    body: bytesToBase64(new Uint8Array(cipherBuf)),
    isEncrypted: true,
    encryptionAlgo: E2EE_CHANNEL_ALGO,
    encryptionIv: bytesToBase64(iv),
    senderKeyVersion: keyEpoch,
  };
}

export async function decryptChannelMessage(
  channelKey: CryptoKey,
  ciphertextB64: string,
  ivB64: string,
  channelId: string,
  keyEpoch: number
): Promise<string> {
  const iv = base64ToBytes(ivB64);
  const cipher = base64ToBytes(ciphertextB64);
  const aad = new TextEncoder().encode(`taskly-ch-e2ee-v1:${channelId}:${keyEpoch}`);
  const plainBuf = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: iv as BufferSource, additionalData: aad },
    channelKey,
    cipher as BufferSource
  );
  return new TextDecoder().decode(plainBuf);
}
