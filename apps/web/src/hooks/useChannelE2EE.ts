import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { E2EEChannelStateDTO, MessageDTO } from "@taskly/shared";
import { api } from "@/lib/api";
import type { useE2EE } from "@/hooks/useE2EE";
import {
  E2EE_CHANNEL_ALGO,
  decryptChannelMessage,
  encryptChannelMessage,
  generateChannelKey,
  unwrapChannelKeyFromSender,
  wrapChannelKeyForMember,
} from "@/lib/e2ee";

/**
 * Always-on default group channel E2EE hook.
 * - Unwraps every authorized epoch key locally via ECDH P-256 envelopes.
 * - Automatically initializes the current epoch content key if none exists yet.
 * - Automatically backfills wrapped key envelopes for newly onboarded members.
 */
export function useChannelE2EE(
  channelId: string | null | undefined,
  enabled: boolean,
  e2ee: ReturnType<typeof useE2EE>
) {
  const qc = useQueryClient();
  const [epochKeys, setEpochKeys] = useState<Map<number, CryptoKey>>(new Map());
  const [initializing, setInitializing] = useState(false);
  const initInFlightRef = useRef<string | null>(null);
  const backfillInFlightRef = useRef<string | null>(null);

  const queryKey = ["e2ee-channel-state", channelId];
  const { data: state = null, refetch } = useQuery({
    queryKey,
    queryFn: () => api.get<E2EEChannelStateDTO>(`/e2ee/channels/${channelId}/state`),
    enabled: Boolean(channelId && enabled && e2ee.status === "ready"),
    staleTime: 15_000,
  });

  // Reset cached keys when switching channels
  useEffect(() => {
    setEpochKeys(new Map());
    initInFlightRef.current = null;
    backfillInFlightRef.current = null;
  }, [channelId]);

  // Unwrap envelopes + auto-init current epoch key + backfill missing members
  useEffect(() => {
    if (!channelId || !enabled || !state || e2ee.status !== "ready" || !e2ee.localKey) {
      return;
    }
    let cancelled = false;
    const localKey = e2ee.localKey;

    async function sync() {
      if (!state || !channelId) return;
      const nextMap = new Map<number, CryptoKey>();

      for (const env of state.myEnvelopes) {
        try {
          const ck = await unwrapChannelKeyFromSender(
            env.wrappedKey,
            env.wrapIv,
            localKey.privateKey,
            env.senderPublicKeyJwk,
            channelId,
            env.keyEpoch
          );
          nextMap.set(env.keyEpoch, ck);
        } catch {
          // Skip unreadable envelope (e.g., rotated identity key)
        }
      }

      if (cancelled) return;
      setEpochKeys(new Map(nextMap));

      const currentEpoch = state.keyEpoch;
      const membersWithKeys = state.members.filter((m) => Boolean(m.publicKeyJwk));

      // Case A: No envelope exists for current epoch yet — initialize a fresh AES-256-GCM content key
      if (!nextMap.has(currentEpoch)) {
        const keyMarker = `${channelId}:${currentEpoch}`;
        // Only auto-create if nobody else has created an envelope for this epoch yet
        const anyoneHasCurrent = state.members.some((m) => m.hasCurrentEnvelope);
        if (!anyoneHasCurrent && initInFlightRef.current !== keyMarker) {
          initInFlightRef.current = keyMarker;
          setInitializing(true);
          try {
            const ck = await generateChannelKey();
            const envelopes = [];
            for (const m of membersWithKeys) {
              if (!m.publicKeyJwk) continue;
              const wrapped = await wrapChannelKeyForMember(
                ck,
                localKey.privateKey,
                m.publicKeyJwk,
                channelId,
                currentEpoch
              );
              envelopes.push({
                recipientId: m.userId,
                wrappedKey: wrapped.wrappedKey,
                wrapIv: wrapped.wrapIv,
                senderKeyVersion: localKey.keyVersion,
                algorithm: E2EE_CHANNEL_ALGO,
              });
            }
            // Guarantee self envelope is always included even if member list lagged
            if (!envelopes.some((e) => e.recipientId === localKey.userId)) {
              const wrappedSelf = await wrapChannelKeyForMember(
                ck,
                localKey.privateKey,
                localKey.publicKeyJwk,
                channelId,
                currentEpoch
              );
              envelopes.push({
                recipientId: localKey.userId,
                wrappedKey: wrappedSelf.wrappedKey,
                wrapIv: wrappedSelf.wrapIv,
                senderKeyVersion: localKey.keyVersion,
                algorithm: E2EE_CHANNEL_ALGO,
              });
            }
            await api.post(`/e2ee/channels/${channelId}/envelopes`, {
              keyEpoch: currentEpoch,
              rotate: false,
              envelopes,
            });
            if (!cancelled) {
              nextMap.set(currentEpoch, ck);
              setEpochKeys(new Map(nextMap));
              await qc.invalidateQueries({ queryKey });
            }
          } catch {
            initInFlightRef.current = null;
          } finally {
            if (!cancelled) setInitializing(false);
          }
        }
        return;
      }

      // Case B: We already hold current epoch key — backfill any newly onboarded members missing an envelope
      const missingMembers = membersWithKeys.filter((m) => !m.hasCurrentEnvelope);
      if (missingMembers.length > 0) {
        const bfKey = `${channelId}:${currentEpoch}:${missingMembers.map((m) => m.userId).sort().join(",")}`;
        if (backfillInFlightRef.current !== bfKey) {
          backfillInFlightRef.current = bfKey;
          try {
            const ck = nextMap.get(currentEpoch)!;
            const envelopes = [];
            for (const m of missingMembers) {
              if (!m.publicKeyJwk) continue;
              const wrapped = await wrapChannelKeyForMember(
                ck,
                localKey.privateKey,
                m.publicKeyJwk,
                channelId,
                currentEpoch
              );
              envelopes.push({
                recipientId: m.userId,
                wrappedKey: wrapped.wrappedKey,
                wrapIv: wrapped.wrapIv,
                senderKeyVersion: localKey.keyVersion,
                algorithm: E2EE_CHANNEL_ALGO,
              });
            }
            if (envelopes.length > 0) {
              await api.post(`/e2ee/channels/${channelId}/envelopes`, {
                keyEpoch: currentEpoch,
                rotate: false,
                envelopes,
              });
              await qc.invalidateQueries({ queryKey });
            }
          } catch {
            backfillInFlightRef.current = null;
          }
        }
      }
    }

    void sync();
    return () => {
      cancelled = true;
    };
  }, [channelId, enabled, state, e2ee.status, e2ee.localKey, qc]);

  const currentEpoch = state?.keyEpoch ?? 1;
  const currentKey = epochKeys.get(currentEpoch) ?? null;
  const ready = Boolean(enabled && e2ee.status === "ready" && currentKey && channelId);
  const pendingMembersCount = state
    ? state.members.filter((m) => !m.publicKeyJwk).length
    : 0;

  const encrypt = useCallback(
    async (plaintext: string) => {
      if (!channelId) throw new Error("No active channel");
      if (e2ee.status === "locked") {
        throw new Error("Unlock your encryption key to send encrypted messages.");
      }
      if (!currentKey) {
        throw new Error("Setting up channel encryption — try again in a second.");
      }
      return encryptChannelMessage(currentKey, plaintext, channelId, currentEpoch);
    },
    [channelId, e2ee.status, currentKey, currentEpoch]
  );

  const decrypt = useCallback(
    async (msg: MessageDTO): Promise<string> => {
      if (!msg.isEncrypted || !msg.encryptionIv || !channelId) return msg.body;
      const epoch = msg.senderKeyVersion ?? 1;
      const key = epochKeys.get(epoch);
      if (!key) {
        throw new Error("MISSING_EPOCH_KEY");
      }
      return decryptChannelMessage(key, msg.body, msg.encryptionIv, channelId, epoch);
    },
    [channelId, epochKeys]
  );

  return {
    state,
    ready,
    initializing,
    currentEpoch,
    epochKeysSize: epochKeys.size,
    pendingMembersCount,
    encrypt,
    decrypt,
    refetch,
  };
}
