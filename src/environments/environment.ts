import Constants from "expo-constants";
import { Platform } from "react-native";

const LOCAL_IP = "192.168.1.133";
const LOCAL_API_URL = `http://${LOCAL_IP}:3000/api`;
const LOCAL_IOS_SIMULATOR_API_URL = "http://localhost:3000/api";
const LOCAL_ANDROID_EMULATOR_API_URL = "http://10.0.2.2:3000/api";
const LOCAL_ANDROID_DEVICE_API_URL = LOCAL_API_URL;

/** Production API (Render). Used by release builds and runtime "Producción". */
export const PROD_API_URL = "https://api-gym-tracker.onrender.com/api";

/** En local (__DEV__), usa la API de esta máquina. Ponlo a true solo para apuntar a producción. */
const USE_PROD_API_IN_DEV = false;

const androidConstants = Platform.OS === "android" ? Platform.constants : null;
const androidFingerprint = String(
  (androidConstants as { Fingerprint?: string } | null)?.Fingerprint || ""
).toLowerCase();
const androidModel = String(
  (androidConstants as { Model?: string } | null)?.Model || ""
).toLowerCase();
const androidBrand = String(
  (androidConstants as { Brand?: string } | null)?.Brand || ""
).toLowerCase();

const isAndroidEmulator =
  Platform.OS === "android" &&
  (androidFingerprint.includes("generic") ||
    androidFingerprint.includes("emulator") ||
    androidModel.includes("sdk") ||
    androidModel.includes("emulator") ||
    androidBrand.includes("generic"));

const DEFAULT_ANDROID_API_URL = isAndroidEmulator
  ? LOCAL_ANDROID_EMULATOR_API_URL
  : LOCAL_ANDROID_DEVICE_API_URL;

/**
 * Local/dev API URL for the current platform (emulator, simulator, or LAN device).
 * Used by runtime "Local" and as the __DEV__ build default.
 */
export function getLocalApiUrl(): string {
  if (Platform.OS === "android") {
    return (
      process.env.EXPO_PUBLIC_API_URL_ANDROID || DEFAULT_ANDROID_API_URL
    );
  }
  return process.env.EXPO_PUBLIC_API_URL_IOS || LOCAL_IOS_SIMULATOR_API_URL;
}

/**
 * Build-time API URL (before any runtime override).
 * EXPO_PUBLIC_API_URL wins; otherwise __DEV__ → local/prod flag; release → prod.
 */
export function resolveBuildApiUrl(): string {
  if (process.env.EXPO_PUBLIC_API_URL) {
    return process.env.EXPO_PUBLIC_API_URL;
  }
  if (__DEV__) {
    return USE_PROD_API_IN_DEV ? PROD_API_URL : getLocalApiUrl();
  }
  return PROD_API_URL;
}

const RESOLVED_API_URL = resolveBuildApiUrl();

const getAssetBaseUrl = (apiUrl: string) => apiUrl.replace(/\/api\/?$/, "");

const expoExtra = Constants.expoConfig?.extra as
  | {
      appleIap?: {
        monthlyProductId?: string;
        yearlyProductId?: string;
        lifetimeProductId?: string;
      };
    }
  | undefined;

const getExpoPublicEnv = (value?: string, fallback?: string) =>
  value || fallback || "";

export const ENV = {
  /** Build-time default API URL (ignore runtime overrides; prefer getApiBaseUrl). */
  API_URL: RESOLVED_API_URL,
  GOOGLE_CLIENT_ID_IOS: getExpoPublicEnv(
    process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID_IOS
  ),
  GOOGLE_CLIENT_ID_ANDROID: getExpoPublicEnv(
    process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID_ANDROID
  ),
  GOOGLE_CLIENT_ID_WEB: getExpoPublicEnv(
    process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID_WEB
  ),
  APPLE_IAP_MONTHLY_PRODUCT_ID: getExpoPublicEnv(
    process.env.EXPO_PUBLIC_APPLE_IAP_MONTHLY_PRODUCT_ID,
    expoExtra?.appleIap?.monthlyProductId
  ),
  APPLE_IAP_YEARLY_PRODUCT_ID: getExpoPublicEnv(
    process.env.EXPO_PUBLIC_APPLE_IAP_YEARLY_PRODUCT_ID,
    expoExtra?.appleIap?.yearlyProductId
  ),
  APPLE_IAP_LIFETIME_PRODUCT_ID: getExpoPublicEnv(
    process.env.EXPO_PUBLIC_APPLE_IAP_LIFETIME_PRODUCT_ID,
    expoExtra?.appleIap?.lifetimeProductId
  ),
};

export const ENV_ASSETS = {
  API_URL: getAssetBaseUrl(RESOLVED_API_URL),
};
