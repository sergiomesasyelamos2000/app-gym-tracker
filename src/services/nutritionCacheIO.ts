/**
 * AsyncStorage helpers for nutrition offline SoT.
 * Kept separate from nutritionService to avoid circular imports with
 * offlineNutritionService / autoSyncService.
 */

import type {
  ShoppingListItem,
  UserNutritionProfileResponseDto,
} from "@sergiomesasyelamos2000/shared";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useNutritionStore } from "../store/useNutritionStore";
import {
  NUTRITION_PROFILE_KEY,
  NUTRITION_SHOPPING_LIST_KEY,
} from "./nutritionOfflineKeys";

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
  await AsyncStorage.setItem(NUTRITION_SHOPPING_LIST_KEY, JSON.stringify(items));
}

export async function readProfileCache(): Promise<UserNutritionProfileResponseDto | null> {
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
  await AsyncStorage.setItem(NUTRITION_PROFILE_KEY, JSON.stringify(profile));
  useNutritionStore.getState().setUserProfile(profile);
}
