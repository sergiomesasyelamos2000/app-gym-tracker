import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

/** Keep inline to avoid circular import with apiEnvironment helpers. */
export type ApiEnvironmentMode = "default" | "production" | "local";

interface ApiEnvironmentState {
  mode: ApiEnvironmentMode;
  hasHydrated: boolean;
  setHasHydrated: (value: boolean) => void;
  setMode: (mode: ApiEnvironmentMode) => void;
}

export const useApiEnvironmentStore = create<ApiEnvironmentState>()(
  persist(
    (set) => ({
      mode: "default",
      hasHydrated: false,
      setHasHydrated: (value) => set({ hasHydrated: value }),
      setMode: (mode) => set({ mode }),
    }),
    {
      name: "api-environment-storage",
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({
        mode: state.mode,
      }),
      onRehydrateStorage: () => (state, error) => {
        if (error) {
          console.warn("API environment rehydrate error", error);
        }
        useApiEnvironmentStore.getState().setHasHydrated(true);
      },
    }
  )
);

if (useApiEnvironmentStore.persist.hasHydrated()) {
  useApiEnvironmentStore.getState().setHasHydrated(true);
}
