import AsyncStorage from "@react-native-async-storage/async-storage";
import { NUTRITION_SHOPPING_LIST_KEY } from "../nutritionOfflineKeys";
import {
  addShoppingItemOffline,
  deleteShoppingItemOffline,
  toggleShoppingPurchasedOffline,
} from "../offlineNutritionService";
import { getPendingOperations } from "../syncQueue";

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
  readShoppingListCache: jest.fn(async () => {
    const raw = mockMemory.get("@nutrition_shopping_list_v1");
    return raw ? JSON.parse(raw) : null;
  }),
  writeShoppingListCache: jest.fn(async (items: unknown[]) => {
    mockMemory.set("@nutrition_shopping_list_v1", JSON.stringify(items));
  }),
  readProfileCache: jest.fn(async () => null),
  writeProfileCache: jest.fn(),
}));

jest.mock("../../features/nutrition/services/nutritionService", () => ({
  getCurrentUserId: jest.fn(() => "u1"),
  addToShoppingList: jest.fn(),
  updateShoppingListItem: jest.fn(),
  togglePurchased: jest.fn(),
  deleteShoppingListItem: jest.fn(),
  clearPurchasedItems: jest.fn(),
  clearShoppingList: jest.fn(),
  writeDiaryDayCache: jest.fn(),
  createUserProfile: jest.fn(),
  updateUserProfile: jest.fn(),
  updateMacroGoals: jest.fn(),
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

describe("offlineNutritionService shopping", () => {
  beforeEach(() => {
    mockMemory.clear();
    (AsyncStorage.getItem as jest.Mock).mockImplementation(async (key: string) =>
      mockMemory.has(key) ? mockMemory.get(key)! : null
    );
    (AsyncStorage.setItem as jest.Mock).mockImplementation(
      async (key: string, value: string) => {
        mockMemory.set(key, value);
      }
    );
  });

  it("queues CREATE_SHOPPING_ITEM and stores local list", async () => {
    const item = await addShoppingItemOffline({
      productCode: "p1",
      productName: "Leche",
      quantity: 1,
      unit: "unit",
      updatedAt: new Date(),
    });

    expect(item.id.startsWith("local_")).toBe(true);
    const list = JSON.parse(mockMemory.get(NUTRITION_SHOPPING_LIST_KEY) ?? "[]");
    expect(list).toHaveLength(1);
    expect(list[0].productName).toBe("Leche");

    const queue = await getPendingOperations();
    expect(queue.some((op) => op.type === "CREATE_SHOPPING_ITEM")).toBe(true);
  });

  it("toggles purchased offline and folds into CREATE for local ids", async () => {
    const item = await addShoppingItemOffline({
      productCode: "p2",
      productName: "Huevos",
      quantity: 6,
      unit: "unit",
      updatedAt: new Date(),
    });

    const toggled = await toggleShoppingPurchasedOffline(item.id);
    expect(toggled.purchased).toBe(true);

    const queue = await getPendingOperations();
    const creates = queue.filter(
      (op) =>
        op.type === "CREATE_SHOPPING_ITEM" &&
        (op.payload as { id?: string }).id === item.id
    );
    expect(creates).toHaveLength(1);
    expect((creates[0].payload as { purchased?: boolean }).purchased).toBe(true);
  });

  it("deletes local item and drops related queue ops", async () => {
    const item = await addShoppingItemOffline({
      productCode: "p3",
      productName: "Pan",
      quantity: 1,
      unit: "unit",
      updatedAt: new Date(),
    });

    await deleteShoppingItemOffline(item.id);
    const list = JSON.parse(mockMemory.get(NUTRITION_SHOPPING_LIST_KEY) ?? "[]");
    expect(list).toHaveLength(0);

    const queue = await getPendingOperations();
    expect(
      queue.some((op) => (op.payload as { id?: string })?.id === item.id)
    ).toBe(false);
  });
});
