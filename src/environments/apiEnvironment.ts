import {
  ENV,
  PROD_API_URL,
  getLocalApiUrl,
} from "./environment";
import {
  useApiEnvironmentStore,
  type ApiEnvironmentMode,
} from "../store/useApiEnvironmentStore";

export type ApiEnvironmentSelection = "production" | "local";

export type { ApiEnvironmentMode };

const normalizeApiUrl = (value: string) =>
  value.trim().replace(/\/+$/, "").toLowerCase();

export function resolveApiUrlForMode(mode: ApiEnvironmentMode): string {
  if (mode === "production") return PROD_API_URL;
  if (mode === "local") return getLocalApiUrl();
  return ENV.API_URL;
}

/**
 * Effective API base URL for HTTP calls (respects runtime override).
 */
export function getApiBaseUrl(): string {
  const mode = useApiEnvironmentStore.getState().mode;
  return resolveApiUrlForMode(mode);
}

/**
 * Which chip should appear selected in the UI.
 * When mode is `default`, infer from the build-time URL.
 */
export function getSelectedApiEnvironment(): ApiEnvironmentSelection {
  const mode = useApiEnvironmentStore.getState().mode;
  if (mode === "production" || mode === "local") return mode;
  return normalizeApiUrl(ENV.API_URL) === normalizeApiUrl(PROD_API_URL)
    ? "production"
    : "local";
}

export function getApiEnvironmentLabel(
  selection: ApiEnvironmentSelection
): string {
  return selection === "production" ? "Producción" : "Local";
}
