import type { ApiEnvironmentSelection } from "../environments/apiEnvironment";
import {
  getApiBaseUrl,
  getSelectedApiEnvironment,
} from "../environments/apiEnvironment";
import { useApiEnvironmentStore } from "../store/useApiEnvironmentStore";
import { useAuthStore } from "../store/useAuthStore";
import { resetExerciseCatalogCaches } from "./exerciseService";

/**
 * Switch API environment at runtime.
 * Clears session/caches on the current API first, then persists the new mode
 * so in-flight responses cannot stamp the new URL with old payloads.
 */
export async function switchApiEnvironment(
  selection: ApiEnvironmentSelection
): Promise<{ changed: boolean; apiUrl: string }> {
  const current = getSelectedApiEnvironment();
  if (current === selection) {
    return { changed: false, apiUrl: getApiBaseUrl() };
  }

  try {
    await useAuthStore.getState().logout();
  } catch (error) {
    console.warn("[switchApiEnvironment] logout failed", error);
    await useAuthStore.getState().clearAuth();
  }

  try {
    await resetExerciseCatalogCaches();
  } catch (error) {
    console.warn("[switchApiEnvironment] cache reset failed", error);
  }

  useApiEnvironmentStore.getState().setMode(selection);

  return { changed: true, apiUrl: getApiBaseUrl() };
}
