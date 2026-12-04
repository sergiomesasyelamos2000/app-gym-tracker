import AsyncStorage from "@react-native-async-storage/async-storage";
import { NUTRITION_PROFILE_KEY } from "../nutritionOfflineKeys";
import {
  createUserProfileOffline,
  updateUserProfileOffline,
} from "../offlineNutritionService";
import { getPendingOperations } from "../syncQueue";
import { useNutritionStore } from "../../store/useNutritionStore";

const mockMemory = new Map<string, string>();

jest.mock("@react-native-community/netinfo", () => ({
  __esModule: true,
  default: {
    fetch: jest.fn(async () => ({
      isConnected: false,
      isInternetReachable: false,
    })),
    addEventListener: jest.fn(() => jest.fn()),
  },
}));

jest.mock("../nutritionCacheIO", () => ({
  readShoppingListCache: jest.fn(async () => null),
  writeShoppingListCache: jest.fn(),
  readProfileCache: jest.fn(async () => {
    const raw = mockMemory.get("@nutrition_profile_v1");
    return raw ? JSON.parse(raw) : null;
  }),
  writeProfileCache: jest.fn(async (profile: { id: string }) => {
    mockMemory.set("@nutrition_profile_v1", JSON.stringify(profile));
    const { useNutritionStore: store } = require("../../store/useNutritionStore");
    store.getState().setUserProfile(profile);
  }),
}));

jest.mock("../../features/nutrition/services/nutritionService", () => ({
  getCurrentUserId: jest.fn(() => "u1"),
  createUserProfile: jest.fn(),
  updateUserProfile: jest.fn(),
  updateMacroGoals: jest.fn(),
  writeDiaryDayCache: jest.fn(),
  addToShoppingList: jest.fn(),
  updateShoppingListItem: jest.fn(),
  togglePurchased: jest.fn(),
  deleteShoppingListItem: jest.fn(),
  clearPurchasedItems: jest.fn(),
  clearShoppingList: jest.fn(),
  addFoodEntry: jest.fn(),
  updateFoodEntry: jest.fn(),
  deleteFoodEntry: jest.fn(),
  createCustomProduct: jest.fn(),
  updateCustomProduct: jest.fn(),
  deleteCustomProduct: jest.fn(),
  createCustomMeal: jest.fn(),
  updateCustomMeal: jest.fn(),
  deleteCustomMeal: jest.fn(),
  addFavorite: jest.fn(),
  removeFavoriteByProductCode: jest.fn(),
}));

jest.mock("../autoSyncService", () => ({
  processSyncQueue: jest.fn(async () => ({ success: 0, failed: 0 })),
}));

const baseProfile = {
  anthropometrics: {
    weight: 80,
    height: 180,
    age: 30,
    gender: "male" as const,
    activityLevel: "moderate" as const,
  },
  goals: {
    weightGoal: "maintain" as const,
    targetWeight: 80,
    weeklyWeightChange: 0,
  },
  macroGoals: {
    dailyCalories: 2500,
    protein: 180,
    carbs: 250,
    fat: 70,
  },
  preferences: {
    weightUnit: "kg" as const,
    heightUnit: "cm" as const,
  },
};

describe("offlineNutritionService profile", () => {
  beforeEach(() => {
    mockMemory.clear();
    useNutritionStore.setState({
      userProfile: null,
      hasProfile: false,
      todayEntries: [],
      favoritesLastUpdate: null,
    });
    (AsyncStorage.getItem as jest.Mock).mockImplementation(async (key: string) =>
      mockMemory.has(key) ? mockMemory.get(key)! : null
    );
    (AsyncStorage.setItem as jest.Mock).mockImplementation(
      async (key: string, value: string) => {
        mockMemory.set(key, value);
      }
    );
  });

  it("creates profile offline and queues CREATE_USER_PROFILE", async () => {
    const saved = await createUserProfileOffline(baseProfile);
    expect(saved.id.startsWith("local_profile_")).toBe(true);
    expect(useNutritionStore.getState().hasProfile).toBe(true);
    expect(JSON.parse(mockMemory.get(NUTRITION_PROFILE_KEY)!).macroGoals.dailyCalories).toBe(
      2500
    );

    const queue = await getPendingOperations();
    expect(queue.some((op) => op.type === "CREATE_USER_PROFILE")).toBe(true);
  });

  it("coalesces updates into CREATE while local profile is unsynced", async () => {
    await createUserProfileOffline(baseProfile);
    await updateUserProfileOffline({
      macroGoals: { dailyCalories: 2700, protein: 190, carbs: 260, fat: 75 },
    });

    expect(useNutritionStore.getState().userProfile?.macroGoals.dailyCalories).toBe(
      2700
    );

    const queue = await getPendingOperations();
    const creates = queue.filter((op) => op.type === "CREATE_USER_PROFILE");
    const updates = queue.filter((op) => op.type === "UPDATE_USER_PROFILE");
    expect(creates).toHaveLength(1);
    expect(
      (creates[0].payload as { macroGoals: { dailyCalories: number } }).macroGoals
        .dailyCalories
    ).toBe(2700);
    expect(updates).toHaveLength(0);
  });
});
