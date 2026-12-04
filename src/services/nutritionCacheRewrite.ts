/**
 * Rewrite local_* nutrition entity ids across AsyncStorage caches after sync.
 * Mirrors updateLocalRoutineId for the nutrition domain.
 */

import type {
  CustomMealResponseDto,
  CustomProductResponseDto,
  DailyNutritionSummary,
  FavoriteProductResponseDto,
  ShoppingListItem,
} from "@sergiomesasyelamos2000/shared";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  NUTRITION_CUSTOM_MEALS_KEY,
  NUTRITION_CUSTOM_PRODUCTS_KEY,
  NUTRITION_DIARY_CACHE_KEY,
  NUTRITION_FAVORITES_KEY,
  NUTRITION_SHOPPING_LIST_KEY,
} from "./nutritionOfflineKeys";

type DiaryCache = Record<string, DailyNutritionSummary>;

async function rewriteListIds<T extends { id: string }>(
  key: string,
  localId: string,
  serverId: string
): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(key);
    if (!raw) return;
    const list = JSON.parse(raw) as T[];
    if (!Array.isArray(list)) return;
    let changed = false;
    const next = list.map((item) => {
      if (item.id !== localId) return item;
      changed = true;
      return { ...item, id: serverId };
    });
    if (changed) {
      await AsyncStorage.setItem(key, JSON.stringify(next));
    }
  } catch (error) {
    console.error(`[NutritionCacheRewrite] Failed rewriting ${key}:`, error);
  }
}

export async function rewriteNutritionLocalIdInCaches(
  localId: string,
  serverId: string
): Promise<void> {
  if (!localId.startsWith("local_") || !serverId) return;

  try {
    const diaryRaw = await AsyncStorage.getItem(NUTRITION_DIARY_CACHE_KEY);
    if (diaryRaw) {
      const cache = JSON.parse(diaryRaw) as DiaryCache;
      let changed = false;
      for (const date of Object.keys(cache)) {
        const day = cache[date];
        if (!day?.entries?.some((e) => e.id === localId)) continue;
        changed = true;
        cache[date] = {
          ...day,
          entries: day.entries.map((e) =>
            e.id === localId ? { ...e, id: serverId } : e
          ),
        };
      }
      if (changed) {
        await AsyncStorage.setItem(
          NUTRITION_DIARY_CACHE_KEY,
          JSON.stringify(cache)
        );
      }
    }
  } catch (error) {
    console.error("[NutritionCacheRewrite] Diary rewrite failed:", error);
  }

  await rewriteListIds<ShoppingListItem>(
    NUTRITION_SHOPPING_LIST_KEY,
    localId,
    serverId
  );
  await rewriteListIds<CustomProductResponseDto>(
    NUTRITION_CUSTOM_PRODUCTS_KEY,
    localId,
    serverId
  );
  await rewriteListIds<CustomMealResponseDto>(
    NUTRITION_CUSTOM_MEALS_KEY,
    localId,
    serverId
  );
  await rewriteListIds<FavoriteProductResponseDto>(
    NUTRITION_FAVORITES_KEY,
    localId,
    serverId
  );
}
