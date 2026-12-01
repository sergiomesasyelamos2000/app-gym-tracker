import React from "react";

interface SyncProviderProps {
  children: React.ReactNode;
}

// Web fallback: background AsyncStorage auto-sync is native-only for now.
export function SyncProvider({ children }: SyncProviderProps) {
  return <>{children}</>;
}

