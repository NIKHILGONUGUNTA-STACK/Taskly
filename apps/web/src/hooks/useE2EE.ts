import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { E2EEBackupBundleDTO, E2EEPublicKeyDTO } from "@taskly/shared";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import {
  deleteLocalKey,
  deriveDmAesKey,
  generateIdentityKeypair,
  loadLocalKey,
  saveLocalKey,
  unwrapPrivateKeyBackup,
  wrapPrivateKeyBackup,
  type LocalIdentityKey,
} from "@/lib/e2ee";

export type E2EEStatus = "loading" | "missing" | "locked" | "ready";

export function useE2EE() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const userId = user?.id ?? "";

  const [localKey, setLocalKey] = useState<LocalIdentityKey | null>(null);
  const [localLoaded, setLocalLoaded] = useState(false);
  const autoProvisionAttemptedRef = useRef<string | null>(null);

  const {
    data: serverKey = null,
    isLoading: serverLoading,
    refetch: refetchServerKey,
  } = useQuery({
    queryKey: ["e2ee-me", userId],
    queryFn: () => api.get<E2EEPublicKeyDTO | null>("/e2ee/me"),
    enabled: Boolean(userId),
  });

  useEffect(() => {
    let active = true;
    if (!userId) {
      setLocalKey(null);
      setLocalLoaded(true);
      return;
    }
    setLocalLoaded(false);
    loadLocalKey(userId)
      .then((rec) => {
        if (active) setLocalKey(rec);
      })
      .catch(() => {
        if (active) setLocalKey(null);
      })
      .finally(() => {
        if (active) setLocalLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [userId]);

  const keysMatch =
    Boolean(localKey && serverKey) &&
    localKey!.publicKeyJwk.x === serverKey!.publicKeyJwk.x &&
    localKey!.publicKeyJwk.y === serverKey!.publicKeyJwk.y;

  const status: E2EEStatus = !userId
    ? "missing"
    : !localLoaded || serverLoading
    ? "loading"
    : keysMatch
    ? "ready"
    : serverKey
    ? "locked"
    : "missing";

  const enableKeys = useCallback(
    async (allowReplace = false) => {
      if (!userId) throw new Error("Not signed in");
      const pair = await generateIdentityKeypair();
      const uploaded = await api.post<E2EEPublicKeyDTO>("/e2ee/keys", {
        publicKeyJwk: pair.publicKeyJwk,
        fingerprint: pair.fingerprint,
        allowReplace,
      });
      const rec: LocalIdentityKey = {
        userId,
        keyVersion: uploaded.keyVersion,
        fingerprint: uploaded.fingerprint,
        publicKeyJwk: uploaded.publicKeyJwk,
        privateKey: pair.privateKey,
      };
      await saveLocalKey(rec);
      setLocalKey(rec);
      qc.setQueryData(["e2ee-me", userId], uploaded);
      return rec;
    },
    [userId, qc]
  );

  // Always-on default E2EE: automatically provision an ECDH P-256 identity key on first sign-in
  // (never silently overwrites an existing server key when status === "locked").
  useEffect(() => {
    if (!userId || status !== "missing") return;
    if (autoProvisionAttemptedRef.current === userId) return;
    if (typeof window === "undefined" || !window.crypto?.subtle) return;
    autoProvisionAttemptedRef.current = userId;
    void enableKeys(false).catch(() => {
      // Allow retry on next mount/refetch if offline
      autoProvisionAttemptedRef.current = null;
    });
  }, [userId, status, enableKeys]);

  const saveBackup = useCallback(
    async (passphrase: string) => {
      if (!userId || !localKey) {
        throw new Error("Encryption keys are not active on this device");
      }
      if (passphrase.trim().length < 12) {
        throw new Error("Recovery passphrase must be at least 12 characters");
      }
      const wrapped = await wrapPrivateKeyBackup(
        userId,
        localKey.privateKey,
        passphrase.trim()
      );
      await api.post("/e2ee/keys/backup", wrapped);
      await refetchServerKey();
    },
    [userId, localKey, refetchServerKey]
  );

  const unlockWithPassphrase = useCallback(
    async (passphrase: string) => {
      if (!userId) throw new Error("Not signed in");
      const bundle = await api.get<E2EEBackupBundleDTO>("/e2ee/backup");
      const restored = await unwrapPrivateKeyBackup(userId, bundle, passphrase.trim());
      await saveLocalKey(restored);
      setLocalKey(restored);
      await refetchServerKey();
      return restored;
    },
    [userId, refetchServerKey]
  );

  const deleteBackup = useCallback(async () => {
    await api.delete("/e2ee/keys/backup");
    await refetchServerKey();
  }, [refetchServerKey]);

  const resetKeys = useCallback(async () => {
    if (!userId) return;
    await deleteLocalKey(userId);
    return enableKeys(true);
  }, [userId, enableKeys]);

  const deriveAesForPeer = useCallback(
    async (peerKey: E2EEPublicKeyDTO | null, scopeId: string): Promise<CryptoKey | null> => {
      if (status !== "ready" || !localKey || !peerKey) return null;
      return deriveDmAesKey(localKey.privateKey, peerKey.publicKeyJwk, scopeId);
    },
    [status, localKey]
  );

  return {
    status,
    localKey,
    serverKey,
    hasBackup: Boolean(serverKey?.hasBackup),
    enableKeys,
    saveBackup,
    unlockWithPassphrase,
    deleteBackup,
    resetKeys,
    deriveAesForPeer,
    refetchServerKey,
  };
}
