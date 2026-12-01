import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

interface OnboardingState {
  hasSeenOnboarding: boolean;
  hasHydrated: boolean;
  setHasHydrated: (value: boolean) => void;
  completeOnboarding: () => void;
  resetOnboarding: () => void;
}

export const useOnboardingStore = create<OnboardingState>()(
  persist(
    (set) => ({
      hasSeenOnboarding: false,
      hasHydrated: false,
      setHasHydrated: (value) => set({ hasHydrated: value }),
      completeOnboarding: () => set({ hasSeenOnboarding: true }),
      resetOnboarding: () => set({ hasSeenOnboarding: false }),
    }),
    {
      name: "onboarding-storage",
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({
        hasSeenOnboarding: state.hasSeenOnboarding,
      }),
      onRehydrateStorage: () => (state, error) => {
        if (error) {
          console.warn("Onboarding rehydrate error", error);
        }
        useOnboardingStore.getState().setHasHydrated(true);
      },
    }
  )
);

if (useOnboardingStore.persist.hasHydrated()) {
  useOnboardingStore.getState().setHasHydrated(true);
}
