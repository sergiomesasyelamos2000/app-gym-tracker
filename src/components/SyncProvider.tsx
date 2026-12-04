import NetInfo from "@react-native-community/netinfo";
import React, { useEffect } from "react";
import {
  startAutoSync,
  stopAutoSync,
} from "../services/autoSyncService";
import { getPendingCount } from "../services/syncQueue";
import { useSyncStore } from "../store/useSyncStore";

interface SyncProviderProps {
  children: React.ReactNode;
}

/**
 * Boots background sync (AsyncStorage queue). Hevy-style silence for pending
 * work (no offline banners). Exhausted ops move to dead-letter quietly.
 *
 * Live offline mutations use AsyncStorage
 * (`offlineRoutineService` / `offlineNutritionService`) + `@sync_queue`.
 */
export function SyncProvider({ children }: SyncProviderProps) {
  const setPendingOperations = useSyncStore((s) => s.setPendingOperations);

  useEffect(() => {
    let cancelled = false;

    async function initialize() {
      try {
        const count = await getPendingCount();
        if (cancelled) return;
        setPendingOperations(count);
        startAutoSync();
      } catch (error) {
        console.warn("[SyncProvider] Init failed:", error);
        if (!cancelled) {
          startAutoSync();
        }
      }
    }

    void initialize();

    const unsubscribe = NetInfo.addEventListener((state) => {
      if (state.isConnected === true) {
        void getPendingCount().then((count) => {
          if (!cancelled) setPendingOperations(count);
        });
      }
    });

    const interval = setInterval(() => {
      void getPendingCount().then((count) => {
        if (!cancelled) setPendingOperations(count);
      });
    }, 5000);

    return () => {
      cancelled = true;
      stopAutoSync();
      unsubscribe();
      clearInterval(interval);
    };
  }, [setPendingOperations]);

  return <>{children}</>;
}
