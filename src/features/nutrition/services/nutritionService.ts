import * as FileSystem from "expo-file-system";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { apiFetch } from "../../../api/client";
import {
  ChatMessageDto,
  ChatResponseDto,
  CustomMealListItemDto as CustomMealListItem,
  CustomMealResponseDto as CustomMeal,
  CustomProductResponseDto as CustomProduct,
  DailyNutritionSummary,
  FavoriteProductResponseDto as FavoriteProduct,
  FoodEntryResponseDto as FoodEntry,
  MappedProduct as Product,
  ShoppingListItem,
  UserMacroGoals as MacroGoals,
  RecognizeFoodResponseDto,
  UpdateUserNutritionProfileDto,
  UserNutritionProfileResponseDto,
} from "@sergiomesasyelamos2000/shared";
import {
  NUTRITION_CUSTOM_MEALS_KEY,
  NUTRITION_CUSTOM_PRODUCTS_KEY,
  NUTRITION_DIARY_CACHE_KEY,
  NUTRITION_FAVORITES_KEY,
  NUTRITION_PRODUCTS_FIRST_PAGE_KEY,
  NUTRITION_PRODUCTS_FIRST_PAGE_SYNC_KEY,
  NUTRITION_PROFILE_KEY,
  NUTRITION_SHOPPING_LIST_KEY,
} from "../../../services/nutritionOfflineKeys";
import { useAuthStore } from "../../../store/useAuthStore";
import { useNutritionStore } from "../../../store/useNutritionStore";
import type { CaughtError } from "../../../types";
import { getPendingOperations } from "../../../services/syncQueue";

export interface AIUsageResponseDto {
  isPremium: boolean;
  used: number;
  limit: number | null;
  remaining: number | null;
}
const AI_CHAT_TIMEOUT_MS = 25000;

const PRODUCT_CACHE_KEYS = {
  FIRST_PAGE: NUTRITION_PRODUCTS_FIRST_PAGE_KEY,
  LAST_SYNC: NUTRITION_PRODUCTS_FIRST_PAGE_SYNC_KEY,
};

/** Per-date diary snapshots (full DailyNutritionSummary). */
export type NutritionDiaryCache = Record<string, DailyNutritionSummary>;

async function readDiaryCache(): Promise<NutritionDiaryCache | null> {
  try {
    const raw = await AsyncStorage.getItem(NUTRITION_DIARY_CACHE_KEY);
    if (raw == null) return null;
    const parsed = JSON.parse(raw) as NutritionDiaryCache;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

async function writeDiaryCache(cache: NutritionDiaryCache): Promise<void> {
  await safeSetItem(NUTRITION_DIARY_CACHE_KEY, JSON.stringify(cache));
}

/**
 * True when a diary snapshot exists for `date` (including empty entries).
 * False before any successful fetch for that day / after logout purge.
 */
export async function hasLocalDiarySnapshot(date: string): Promise<boolean> {
  const cache = await readDiaryCache();
  if (!cache) return false;
  return Object.prototype.hasOwnProperty.call(cache, date);
}

/**
 * True when any nutrition list snapshot exists (custom/fav) or diary has any day.
 * Used for never-synced empty UX.
 */
export async function hasLocalNutritionSnapshot(): Promise<boolean> {
  const diary = await readDiaryCache();
  if (diary && Object.keys(diary).length > 0) return true;

  for (const key of [
    NUTRITION_CUSTOM_PRODUCTS_KEY,
    NUTRITION_CUSTOM_MEALS_KEY,
    NUTRITION_FAVORITES_KEY,
  ]) {
    try {
      const raw = await AsyncStorage.getItem(key);
      if (raw != null) return true;
    } catch {
      // ignore
    }
  }
  return false;
}

export async function writeDiaryDayCache(
  summary: DailyNutritionSummary
): Promise<void> {
  const cache = (await readDiaryCache()) ?? {};
  await writeDiaryCache({ ...cache, [summary.date]: summary });
}

async function fetchAndCacheDailyEntries(
  _userId: string,
  date: string
): Promise<DailyNutritionSummary> {
  const summary = await apiFetch<DailyNutritionSummary>(
    `nutrition/diary/${date}`,
    { method: "GET" }
  );
  await writeDiaryDayCache(summary);
  return summary;
}

const PRODUCT_CACHE_EXPIRY_MS = 6 * 60 * 60 * 1000; // 6h

type ProductCachePayload = {
  products: Product[];
  total: number;
  pageSize: number;
};

async function safeSetItem(key: string, value: string): Promise<void> {
  try {
    await AsyncStorage.setItem(key, value);
  } catch {
    // Best effort; no bloquear flujo principal por cache.
  }
}

async function readFirstPageProductCache(
  requestedPageSize: number,
): Promise<{ products: Product[]; total: number } | null> {
  try {
    const raw = await AsyncStorage.getItem(PRODUCT_CACHE_KEYS.FIRST_PAGE);
    if (!raw) return null;

    const parsed = JSON.parse(raw) as ProductCachePayload;
    if (!Array.isArray(parsed.products)) return null;

    if (requestedPageSize <= parsed.products.length) {
      return {
        products: parsed.products.slice(0, requestedPageSize),
        total: Number.isFinite(parsed.total)
          ? parsed.total
          : parsed.products.length,
      };
    }

    return {
      products: parsed.products,
      total: Number.isFinite(parsed.total) ? parsed.total : parsed.products.length,
    };
  } catch {
    return null;
  }
}

async function writeFirstPageProductCache(
  pageSize: number,
  data: { products: Product[]; total: number },
): Promise<void> {
  const payload: ProductCachePayload = {
    products: data.products,
    total: data.total,
    pageSize,
  };

  await Promise.all([
    safeSetItem(PRODUCT_CACHE_KEYS.FIRST_PAGE, JSON.stringify(payload)),
    safeSetItem(PRODUCT_CACHE_KEYS.LAST_SYNC, Date.now().toString()),
  ]);
}

async function shouldRevalidateProductCache(
  maxAgeMs: number = PRODUCT_CACHE_EXPIRY_MS,
): Promise<boolean> {
  const raw = await AsyncStorage.getItem(PRODUCT_CACHE_KEYS.LAST_SYNC);
  if (!raw) return true;
  const lastSync = Number.parseInt(raw, 10);
  if (!Number.isFinite(lastSync)) return true;
  return Date.now() - lastSync > maxAgeMs;
}

async function refreshFirstPageProductCacheInBackground(
  pageSize: number,
): Promise<void> {
  try {
    const fresh = await apiFetch<{ products: Product[]; total: number }>(
      `nutrition/products?page=1&pageSize=${pageSize}`,
      {
        method: "GET",
      },
    );

    if (!fresh?.products) return;
    await writeFirstPageProductCache(pageSize, fresh);
  } catch {
    // Best effort refresh.
  }
}

/**
 * Get current user ID from auth store
 * @throws Error if user is not authenticated
 */
export function getCurrentUserId(): string {
  const userId = useAuthStore.getState().user?.id;
  if (!userId) {
    throw new Error("Usuario no autenticado. Inicia sesión.");
  }
  return userId;
}

/** Strip client userId — API identity comes from JWT. */
function omitUserId<T extends object>(payload: T): Omit<T, "userId"> {
  const { userId: _ignored, ...rest } = payload as T & { userId?: string };
  return rest;
}

export async function convertImageToBase64(
  uri: string,
): Promise<string | null> {
  try {
    const base64 = await FileSystem.readAsStringAsync(uri, {
      encoding: "base64",
    });

    // Detectar tipo de imagen
    let mimeType = "image/jpeg";
    if (uri.toLowerCase().includes(".png")) {
      mimeType = "image/png";
    } else if (uri.toLowerCase().includes(".webp")) {
      mimeType = "image/webp";
    }

    return `data:${mimeType};base64,${base64}`;
  } catch (error) {
    console.error("Error converting image to base64:", error);
    return null;
  }
}

// AI Chat
export async function postText(
  text: string,
  history?: ChatMessageDto[],
  _userId?: string,
): Promise<ChatResponseDto> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    controller.abort();
  }, AI_CHAT_TIMEOUT_MS);

  // We need to map the history to match proper types if needed,
  // typically the DTO expects role as 'user'|'assistant'|'system'
  // and history comes as such.
  try {
    return await apiFetch<ChatResponseDto>("nutrition", {
      method: "POST",
      body: JSON.stringify({ text, history }),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeoutId);
  }
}

// Photo analysis
export async function postPhoto(
  formData: FormData,
): Promise<RecognizeFoodResponseDto[]> {
  const response = await apiFetch<
    RecognizeFoodResponseDto[] | { items: RecognizeFoodResponseDto[] | RecognizeFoodResponseDto }
  >("nutrition/photo", {
    method: "POST",
    body: formData,
  });

  if (Array.isArray(response)) {
    return response;
  }

  if (response && "items" in response) {
    return Array.isArray(response.items) ? response.items : [response.items];
  }

  return [];
}

export async function getAIUsage(_userId?: string): Promise<AIUsageResponseDto> {
  return apiFetch<AIUsageResponseDto>("nutrition/usage", {
    method: "GET",
  });
}

// Barcode scanning
export async function scanBarcode(code: string): Promise<Product> {
  return apiFetch<Product>("nutrition/barcode", {
    method: "POST",
    body: JSON.stringify({ code }),
  });
}

// Product search - Lista de productos populares españoles
export async function getProducts(
  page = 1,
  pageSize = 20,
  brand?: string,
  signal?: AbortSignal,
): Promise<{ products: Product[]; total: number }> {
  const normalizedBrand = brand?.trim();
  const isFirstPageWithoutBrand = page === 1 && !normalizedBrand;

  if (isFirstPageWithoutBrand) {
    const cached = await readFirstPageProductCache(pageSize);
    if (cached && cached.products.length > 0) {
      void (async () => {
        if (await shouldRevalidateProductCache()) {
          await refreshFirstPageProductCacheInBackground(pageSize);
        }
      })();
      return cached;
    }
  }

  const brandParam = brand?.trim()
    ? `&brand=${encodeURIComponent(brand.trim())}`
    : "";
  try {
    const data = await apiFetch<{ products: Product[]; total: number }>(
      `nutrition/products?page=${page}&pageSize=${pageSize}${brandParam}`,
      {
        method: "GET",
        signal,
      },
    );

    if (isFirstPageWithoutBrand && data?.products?.length) {
      await writeFirstPageProductCache(pageSize, data);
    }

    return data;
  } catch (error) {
    if (isFirstPageWithoutBrand) {
      const cached = await readFirstPageProductCache(pageSize);
      if (cached && cached.products.length > 0) {
        return cached;
      }
    }
    throw error;
  }
}

export async function prefetchProductCatalog(options?: {
  force?: boolean;
  pageSize?: number;
}): Promise<void> {
  try {
    const force = options?.force === true;
    const pageSize = options?.pageSize ?? 24;

    if (!force && !(await shouldRevalidateProductCache())) {
      return;
    }

    const data = await apiFetch<{ products: Product[]; total: number }>(
      `nutrition/products?page=1&pageSize=${pageSize}`,
      {
        method: "GET",
      },
    );

    if (!data?.products?.length) return;
    await writeFirstPageProductCache(pageSize, data);
  } catch {
    // Best effort prefetch. Existing cache continues to be used.
  }
}

// Búsqueda avanzada de productos por nombre (local-first + enrich)
export type ProductSearchPhase = "local" | "full";

export type ProductSearchResult = {
  products: Product[];
  total: number;
  incomplete?: boolean;
};

const SEARCH_RESULT_CACHE_TTL_MS = 2 * 60 * 1000;
const SEARCH_RESULT_CACHE_MAX = 40;
const searchResultCache = new Map<
  string,
  { expiresAt: number; value: ProductSearchResult }
>();

function buildSearchCacheKey(
  searchTerm: string,
  page: number,
  pageSize: number,
  brand: string | undefined,
  phase: ProductSearchPhase,
  includeOverlay: boolean,
): string {
  return [
    phase,
    normalizeSearchTerm(searchTerm),
    page,
    pageSize,
    brand?.trim().toLowerCase() ?? "",
    includeOverlay ? "1" : "0",
  ].join("|");
}

function readSearchCache(key: string): ProductSearchResult | null {
  const cached = searchResultCache.get(key);
  if (!cached) return null;
  if (cached.expiresAt <= Date.now()) {
    searchResultCache.delete(key);
    return null;
  }
  return cached.value;
}

function writeSearchCache(key: string, value: ProductSearchResult): void {
  searchResultCache.set(key, {
    expiresAt: Date.now() + SEARCH_RESULT_CACHE_TTL_MS,
    value,
  });
  if (searchResultCache.size <= SEARCH_RESULT_CACHE_MAX) return;
  const oldestKey = searchResultCache.keys().next().value;
  if (oldestKey) searchResultCache.delete(oldestKey);
}

export async function searchProductsByName(
  searchTerm: string,
  page = 1,
  pageSize = 20,
  brand?: string,
  includeOverlay = false,
  signal?: AbortSignal,
  phase: ProductSearchPhase = "full",
): Promise<ProductSearchResult> {
  if (!searchTerm || searchTerm.trim().length === 0) {
    return { products: [], total: 0, incomplete: false };
  }

  const trimmed = searchTerm.trim();
  const cacheKey = buildSearchCacheKey(
    trimmed,
    page,
    pageSize,
    brand,
    phase,
    includeOverlay,
  );
  const cached = readSearchCache(cacheKey);
  if (cached) {
    return cached;
  }

  const brandParam = brand?.trim()
    ? `&brand=${encodeURIComponent(brand.trim())}`
    : "";
  const result = await apiFetch<ProductSearchResult>(
    `nutrition/products/search?q=${encodeURIComponent(
      trimmed,
    )}&page=${page}&pageSize=${pageSize}&phase=${phase}&overlay=${
      includeOverlay ? "1" : "0"
    }${brandParam}`,
    {
      method: "GET",
      signal,
    },
  );

  const normalized: ProductSearchResult = {
    products: result?.products ?? [],
    total: result?.total ?? 0,
    incomplete: result?.incomplete === true,
  };

  if (normalized.products.length > 0 || phase === "local") {
    writeSearchCache(cacheKey, normalized);
  }

  return normalized;
}

/**
 * Two-phase search: paint local catalog ASAP, then merge public enrichment.
 */
export async function searchProductsProgressive(
  searchTerm: string,
  page = 1,
  pageSize = 20,
  brand?: string,
  signal?: AbortSignal,
  onLocalResults?: (result: ProductSearchResult) => void,
): Promise<ProductSearchResult> {
  const local = await searchProductsByName(
    searchTerm,
    page,
    pageSize,
    brand,
    false,
    signal,
    "local",
  );
  onLocalResults?.(local);

  if (signal?.aborted) {
    const abortError = new Error("Aborted");
    abortError.name = "AbortError";
    throw abortError;
  }

  // Always enrich page 1 so the catalog keeps growing; skip if local already full
  // and caller only paginates — still enrich when incomplete or short.
  if (page > 1 && local.products.length >= pageSize && !local.incomplete) {
    return local;
  }

  try {
    const full = await searchProductsByName(
      searchTerm,
      page,
      pageSize,
      brand,
      false,
      signal,
      "full",
    );
    const merged = dedupeProducts([
      ...(local.products ?? []),
      ...(full.products ?? []),
    ]).slice(0, pageSize);

    return {
      products: merged,
      total: Math.max(full.total ?? 0, merged.length),
      incomplete: false,
    };
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw error;
    }
    // Keep local results if enrichment fails.
    return local;
  }
}

function normalizeSearchTerm(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\w\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function dedupeProducts(products: Product[]): Product[] {
  const byKey = new Map<string, Product>();
  for (const product of products) {
    const key =
      product.code && product.code.trim().length > 0
        ? `code:${product.code}`
        : `name:${(product.name ?? "").trim().toLowerCase()}|brand:${(
            product.brand ?? ""
          )
            .trim()
            .toLowerCase()}`;

    if (!byKey.has(key)) {
      byKey.set(key, product);
    }
  }
  return Array.from(byKey.values());
}

// Get product detail by code
export async function getProductDetail(code: string): Promise<Product> {
  return apiFetch<Product>(`nutrition/products/${code}`, {
    method: "GET",
  });
}

async function readProfileCache(): Promise<UserNutritionProfileResponseDto | null> {
  try {
    const raw = await AsyncStorage.getItem(NUTRITION_PROFILE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as UserNutritionProfileResponseDto;
  } catch {
    return null;
  }
}

export async function writeProfileCache(
  profile: UserNutritionProfileResponseDto
): Promise<void> {
  await safeSetItem(NUTRITION_PROFILE_KEY, JSON.stringify(profile));
  useNutritionStore.getState().setUserProfile(profile);
}

async function fetchAndCacheUserProfile(): Promise<UserNutritionProfileResponseDto> {
  const profile = await apiFetch<UserNutritionProfileResponseDto>(
    "nutrition/profile",
    { method: "GET" }
  );
  await writeProfileCache(profile);
  return profile;
}

// User Profile Management — local-first
export async function getUserProfile(
  _userId?: string,
): Promise<UserNutritionProfileResponseDto> {
  const cached = await readProfileCache();
  const networkPromise = fetchAndCacheUserProfile().catch(
    (error: CaughtError) => {
      console.warn("[NutritionService] Profile refresh failed:", error);
      return null;
    }
  );

  if (cached) {
    void networkPromise;
    return cached;
  }

  const fresh = await networkPromise;
  if (fresh) return fresh;

  const storeProfile = useNutritionStore.getState().userProfile;
  if (storeProfile) return storeProfile;

  throw new Error("No se pudo cargar el perfil de nutrición");
}

export async function createUserProfile(
  profile: Omit<
    UserNutritionProfileResponseDto,
    "id" | "createdAt" | "updatedAt" | "userId"
  > & {
    userId?: string;
  },
): Promise<UserNutritionProfileResponseDto> {
  // Transformar el objeto para que coincida con CreateUserNutritionProfileDto
  // Asegurarse de que todos los valores numéricos estén redondeados para compatibilidad con la base de datos
  // Identity comes from JWT on the API (do not send userId).
  const dto = {
    anthropometrics: {
      weight: Math.round(profile.anthropometrics.weight * 10) / 10, // Redondear a 1 decimal
      height: Math.round(profile.anthropometrics.height),
      age: Math.round(profile.anthropometrics.age),
      gender: profile.anthropometrics.gender,
      activityLevel: profile.anthropometrics.activityLevel,
    },
    goals: {
      weightGoal: profile.goals.weightGoal,
      targetWeight: Math.round(profile.goals.targetWeight * 10) / 10, // Redondear a 1 decimal
      weeklyWeightChange:
        Math.round(profile.goals.weeklyWeightChange * 100) / 100, // Redondear a 2 decimales
    },
    macroGoals: {
      dailyCalories: Math.round(profile.macroGoals.dailyCalories), // Entero
      protein: Math.round(profile.macroGoals.protein), // Entero
      carbs: Math.round(profile.macroGoals.carbs), // Entero
      fat: Math.round(profile.macroGoals.fat), // Entero
    },
    preferences: {
      weightUnit: profile.preferences.weightUnit,
      heightUnit: profile.preferences.heightUnit,
    },
  };

  return apiFetch<UserNutritionProfileResponseDto>("nutrition/profile", {
    method: "POST",
    body: JSON.stringify(dto),
  });
}

export async function updateUserProfile(
  updates: UpdateUserNutritionProfileDto,
  _userId?: string,
): Promise<UserNutritionProfileResponseDto> {
  return apiFetch<UserNutritionProfileResponseDto>("nutrition/profile", {
    method: "PUT",
    body: JSON.stringify(updates),
  });
}

export async function updateMacroGoals(
  goals: MacroGoals,
  _userId?: string,
): Promise<UserNutritionProfileResponseDto> {
  return apiFetch<UserNutritionProfileResponseDto>("nutrition/profile/goals", {
    method: "PUT",
    body: JSON.stringify(goals),
  });
}

// Food Diary Management
export async function addFoodEntry(
  entry: Omit<FoodEntry, "id" | "createdAt" | "userId"> & { userId?: string },
): Promise<FoodEntry> {
  return apiFetch<FoodEntry>("nutrition/diary", {
    method: "POST",
    body: JSON.stringify(omitUserId({ ...entry })),
  });
}

function emptyDiaryTotals(): DailyNutritionSummary["totals"] {
  return {
    calories: 0,
    protein: 0,
    carbs: 0,
    fat: 0,
    sugar: 0,
    fiber: 0,
    sodium: 0,
  };
}

function syntheticEmptyDiaryDay(date: string): DailyNutritionSummary {
  const profile = useNutritionStore.getState().userProfile;
  return {
    date,
    entries: [],
    totals: emptyDiaryTotals(),
    goals: {
      dailyCalories: profile?.macroGoals?.dailyCalories ?? 0,
      protein: profile?.macroGoals?.protein ?? 0,
      carbs: profile?.macroGoals?.carbs ?? 0,
      fat: profile?.macroGoals?.fat ?? 0,
    },
    hasProfile: useNutritionStore.getState().hasProfile || !!profile,
  };
}

async function hasPendingDiaryOpsForDate(date: string): Promise<boolean> {
  const ops = await getPendingOperations();
  const cache = await readDiaryCache();
  const dayEntryIds = new Set(
    (cache?.[date]?.entries ?? []).map((entry) => entry.id)
  );
  return ops.some((op) => {
    if (op.type === "CREATE_FOOD_ENTRY") {
      return (op.payload as { date?: string }).date === date;
    }
    if (op.type === "UPDATE_FOOD_ENTRY" || op.type === "DELETE_FOOD_ENTRY") {
      return dayEntryIds.has((op.payload as { id: string }).id);
    }
    return false;
  });
}

/**
 * Offline-first diary day: return local snapshot immediately when present;
 * refresh from network in the background. Unvisited day offline → empty day.
 */
export async function getDailyEntries(
  userId: string,
  date: string,
): Promise<DailyNutritionSummary> {
  const cache = await readDiaryCache();
  const cached = cache?.[date];

  const networkPromise = (async () => {
    try {
      const summary = await apiFetch<DailyNutritionSummary>(
        `nutrition/diary/${date}`,
        { method: "GET" }
      );
      const pendingBlocks = await hasPendingDiaryOpsForDate(date);
      if (pendingBlocks) {
        // Keep local entries; refresh goals/hasProfile only.
        const local = (await readDiaryCache())?.[date];
        if (local) {
          const merged: DailyNutritionSummary = {
            ...local,
            goals: summary.goals,
            hasProfile: summary.hasProfile || local.hasProfile,
          };
          await writeDiaryDayCache(merged);
          return merged;
        }
      }
      await writeDiaryDayCache(summary);
      return summary;
    } catch (error: CaughtError) {
      console.warn(
        "[NutritionService] Background diary refresh failed:",
        error
      );
      return null;
    }
  })();

  if (cached) {
    void networkPromise;
    return cached;
  }

  const fresh = await networkPromise;
  if (fresh) return fresh;

  const empty = syntheticEmptyDiaryDay(date);
  await writeDiaryDayCache(empty);
  return empty;
}

export async function updateFoodEntry(
  entryId: string,
  updates: Partial<FoodEntry>,
): Promise<FoodEntry> {
  return apiFetch<FoodEntry>(`nutrition/diary/${entryId}`, {
    method: "PUT",
    body: JSON.stringify(omitUserId({ ...updates })),
  });
}

export async function deleteFoodEntry(entryId: string): Promise<void> {
  return apiFetch<void>(`nutrition/diary/${entryId}`, {
    method: "DELETE",
  });
}

// Get weekly/monthly summaries
export async function getWeeklySummary(
  startDate: string,
  _userId?: string,
): Promise<DailyNutritionSummary[]> {
  return apiFetch<DailyNutritionSummary[]>(
    `nutrition/diary/weekly?startDate=${startDate}`,
    {
      method: "GET",
    },
  );
}

export async function getMonthlySummary(
  year: number,
  month: number,
  _userId?: string,
): Promise<DailyNutritionSummary[]> {
  return apiFetch<DailyNutritionSummary[]>(
    `nutrition/diary/monthly?year=${year}&month=${month}`,
    {
      method: "GET",
    },
  );
}

// ==================== SHOPPING LIST ====================

export async function readShoppingListCache(): Promise<ShoppingListItem[] | null> {
  try {
    const raw = await AsyncStorage.getItem(NUTRITION_SHOPPING_LIST_KEY);
    if (raw == null) return null;
    const parsed = JSON.parse(raw) as ShoppingListItem[];
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export async function writeShoppingListCache(
  items: ShoppingListItem[]
): Promise<void> {
  await safeSetItem(NUTRITION_SHOPPING_LIST_KEY, JSON.stringify(items));
}

async function hasPendingShoppingOps(): Promise<boolean> {
  const ops = await getPendingOperations();
  return ops.some(
    (op) =>
      op.type === "CREATE_SHOPPING_ITEM" ||
      op.type === "UPDATE_SHOPPING_ITEM" ||
      op.type === "DELETE_SHOPPING_ITEM" ||
      op.type === "TOGGLE_SHOPPING_PURCHASED" ||
      op.type === "CLEAR_SHOPPING_PURCHASED" ||
      op.type === "CLEAR_SHOPPING_ALL"
  );
}

async function fetchAndCacheShoppingList(): Promise<ShoppingListItem[]> {
  const list = await apiFetch<ShoppingListItem[]>("nutrition/shopping-list", {
    method: "GET",
  });
  if (!(await hasPendingShoppingOps())) {
    await writeShoppingListCache(list);
  }
  return list;
}

export async function addToShoppingList(
  item: Omit<ShoppingListItem, "id" | "createdAt" | "purchased" | "userId"> & {
    userId?: string;
  },
): Promise<ShoppingListItem> {
  return apiFetch<ShoppingListItem>("nutrition/shopping-list", {
    method: "POST",
    body: JSON.stringify(omitUserId({ ...item })),
  });
}

/** Local-first shopping list with background refresh. */
export async function getShoppingList(
  _userId?: string,
): Promise<ShoppingListItem[]> {
  const cached = await readShoppingListCache();
  const networkPromise = fetchAndCacheShoppingList().catch(
    (error: CaughtError) => {
      console.warn("[NutritionService] Shopping list refresh failed:", error);
      return null;
    }
  );

  if (cached) {
    void networkPromise;
    return cached;
  }

  const fresh = await networkPromise;
  if (fresh) return fresh;

  return [];
}

export async function updateShoppingListItem(
  itemId: string,
  updates: Partial<ShoppingListItem>,
): Promise<ShoppingListItem> {
  return apiFetch<ShoppingListItem>(`nutrition/shopping-list/${itemId}`, {
    method: "PUT",
    body: JSON.stringify(omitUserId({ ...updates })),
  });
}

export async function togglePurchased(
  itemId: string,
  _userId?: string,
): Promise<ShoppingListItem> {
  return apiFetch<ShoppingListItem>(
    `nutrition/shopping-list/${itemId}/toggle`,
    {
      method: "PUT",
    },
  );
}

export async function deleteShoppingListItem(itemId: string): Promise<void> {
  return apiFetch<void>(`nutrition/shopping-list/${itemId}`, {
    method: "DELETE",
  });
}

export async function clearPurchasedItems(_userId?: string): Promise<number> {
  return apiFetch<number>("nutrition/shopping-list/purchased", {
    method: "DELETE",
  });
}

export async function clearShoppingList(_userId?: string): Promise<void> {
  return apiFetch<void>("nutrition/shopping-list/all", {
    method: "DELETE",
  });
}

// ==================== FAVORITES ====================

export async function addFavorite(
  favorite: Omit<FavoriteProduct, "id" | "createdAt" | "userId"> & {
    userId?: string;
  },
): Promise<FavoriteProduct> {
  return apiFetch<FavoriteProduct>("nutrition/favorites", {
    method: "POST",
    body: JSON.stringify(omitUserId({ ...favorite })),
  });
}

export async function getFavorites(
  _userId?: string,
): Promise<FavoriteProduct[]> {
  return apiFetch<FavoriteProduct[]>("nutrition/favorites", {
    method: "GET",
  });
}

export async function isFavorite(
  productCode: string,
  _userId?: string,
): Promise<boolean> {
  return apiFetch<boolean>(`nutrition/favorites/check/${productCode}`, {
    method: "GET",
  });
}

export async function removeFavoriteByProductCode(
  productCode: string,
  _userId?: string,
): Promise<void> {
  return apiFetch<void>(`nutrition/favorites/product/${productCode}`, {
    method: "DELETE",
  });
}

export async function searchFavorites(
  query: string,
  _userId?: string,
): Promise<FavoriteProduct[]> {
  return apiFetch<FavoriteProduct[]>(
    `nutrition/favorites/search?query=${encodeURIComponent(query)}`,
    {
      method: "GET",
    },
  );
}

// ==================== CUSTOM PRODUCTS ====================

export async function createCustomProduct(
  product: Omit<CustomProduct, "id" | "createdAt" | "updatedAt" | "userId"> & {
    userId?: string;
  },
): Promise<CustomProduct> {
  // Convertir imagen a base64 si existe
  let imageBase64: string | undefined = undefined;
  if (product.image && product.image.startsWith("file://")) {
    imageBase64 = (await convertImageToBase64(product.image)) || undefined;
  } else if (product.image) {
    imageBase64 = product.image; // Ya es una URL o base64
  }

  return apiFetch<CustomProduct>("nutrition/custom-products", {
    method: "POST",
    body: JSON.stringify({
      ...omitUserId({ ...product }),
      image: imageBase64,
    }),
  });
}

export async function getCustomProducts(
  _userId?: string,
): Promise<CustomProduct[]> {
  return apiFetch<CustomProduct[]>("nutrition/custom-products", {
    method: "GET",
  });
}

export async function getCustomProductById(
  productId: string,
  _userId?: string,
): Promise<CustomProduct> {
  return apiFetch<CustomProduct>(`nutrition/custom-products/${productId}`, {
    method: "GET",
  });
}

export async function updateCustomProduct(
  productId: string,
  updates: Partial<CustomProduct>,
): Promise<CustomProduct> {
  // Convertir imagen a base64 si existe y es local
  let imageBase64 = updates.image;
  if (imageBase64 && imageBase64.startsWith("file://")) {
    imageBase64 = (await convertImageToBase64(imageBase64)) || undefined;
  }

  return apiFetch<CustomProduct>(`nutrition/custom-products/${productId}`, {
    method: "PUT",
    body: JSON.stringify({
      ...omitUserId({ ...updates }),
      image: imageBase64,
    }),
  });
}

export async function deleteCustomProduct(productId: string): Promise<void> {
  return apiFetch<void>(`nutrition/custom-products/${productId}`, {
    method: "DELETE",
  });
}

export async function searchCustomProducts(
  query: string,
  _userId?: string,
): Promise<CustomProduct[]> {
  return apiFetch<CustomProduct[]>(
    `nutrition/custom-products/search?query=${encodeURIComponent(query)}`,
    {
      method: "GET",
    },
  );
}

// ==================== CUSTOM MEALS ====================

export async function createCustomMeal(
  meal: Omit<
    CustomMeal,
    | "id"
    | "createdAt"
    | "updatedAt"
    | "totalCalories"
    | "totalProtein"
    | "totalCarbs"
    | "totalFat"
    | "userId"
  > & {
    userId?: string;
    image?: string | null;
    imageKind?: "user" | "auto";
  },
): Promise<CustomMeal> {
  let imagePayload: string | null | undefined = meal.image;
  if (meal.image && meal.image.startsWith("file://")) {
    imagePayload = (await convertImageToBase64(meal.image)) || null;
  }

  const body: Record<string, unknown> = {
    ...omitUserId({ ...meal }),
    imageKind: meal.imageKind ?? "auto",
  };

  if (imagePayload === null) {
    body.image = null;
  } else if (imagePayload !== undefined) {
    body.image = imagePayload;
  } else {
    delete body.image;
  }

  return apiFetch<CustomMeal>("nutrition/custom-meals", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function getCustomMeals(
  _userId?: string,
): Promise<CustomMealListItem[]> {
  return apiFetch<CustomMealListItem[]>("nutrition/custom-meals", {
    method: "GET",
  });
}

export async function getCustomMealById(
  mealId: string,
  _userId?: string,
): Promise<CustomMeal> {
  return apiFetch<CustomMeal>(`nutrition/custom-meals/${mealId}`, {
    method: "GET",
  });
}

export async function updateCustomMeal(
  mealId: string,
  updates: Partial<CustomMeal> & {
    image?: string | null;
    imageKind?: "user" | "auto";
  },
): Promise<CustomMeal> {
  let imagePayload: string | null | undefined = updates.image;
  if (imagePayload && imagePayload.startsWith("file://")) {
    imagePayload = (await convertImageToBase64(imagePayload)) || null;
  }

  const body: Record<string, unknown> = {
    ...omitUserId({ ...updates }),
    imageKind: updates.imageKind ?? "auto",
  };

  if (imagePayload === null) {
    body.image = null;
  } else if (imagePayload !== undefined) {
    body.image = imagePayload;
  } else {
    delete body.image;
  }

  return apiFetch<CustomMeal>(`nutrition/custom-meals/${mealId}`, {
    method: "PUT",
    body: JSON.stringify(body),
  });
}

export async function deleteCustomMeal(mealId: string): Promise<void> {
  return apiFetch<void>(`nutrition/custom-meals/${mealId}`, {
    method: "DELETE",
  });
}

export async function duplicateCustomMeal(mealId: string): Promise<CustomMeal> {
  return apiFetch<CustomMeal>(`nutrition/custom-meals/${mealId}/duplicate`, {
    method: "POST",
  });
}

export async function searchCustomMeals(
  query: string,
  _userId?: string,
): Promise<CustomMealListItem[]> {
  return apiFetch<CustomMealListItem[]>(
    `nutrition/custom-meals/search?query=${encodeURIComponent(query)}`,
    {
      method: "GET",
    },
  );
}
