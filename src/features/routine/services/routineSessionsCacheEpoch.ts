import AsyncStorage from "@react-native-async-storage/async-storage";

const SESSIONS_CACHE_KEY = "@sessions_cache_v2";

/** Bumped on logout so in-flight enrich cannot write the previous user's sessions. */
let sessionsCacheWriteEpoch = 0;

export function getRoutineSessionsCacheWriteEpoch(): number {
  return sessionsCacheWriteEpoch;
}

/**
 * Drop the sessions cache and invalidate in-flight persist writers.
 * Call from clearAuth / logout.
 *
 * Kept outside routineService to avoid require cycles:
 * api/client → authStore → clearRoutineOfflineData → routineService → api/client
 */
export function invalidateRoutineSessionsCacheWrites(): void {
  sessionsCacheWriteEpoch += 1;
  void AsyncStorage.removeItem(SESSIONS_CACHE_KEY);
}
