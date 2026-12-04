import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  NUTRITION_PLANS_LIST_KEY,
  NUTRITION_PLAN_ACTIVE_KEY,
  NUTRITION_PLAN_LAST_DETAIL_KEY,
} from "../nutritionOfflineKeys";
import {
  activateNutritionPlanOffline,
  deleteNutritionPlanOffline,
  updateNutritionPlanOffline,
} from "../offlineNutritionPlansService";
import { getPendingOperations } from "../syncQueue";

const mockMemory = new Map<string, string>();

const samplePlan = {
  id: "plan-1",
  userId: "u1",
  name: "Plan test",
  status: "draft" as const,
  durationDays: 7,
  planData: { days: [] },
  macroSnapshot: null,
  avgDailyCalories: 2000,
  avgDailyProtein: 150,
  avgDailyCarbs: 200,
  avgDailyFat: 60,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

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

jest.mock("../../features/nutrition/services/nutritionPlansService", () => ({
  activateNutritionPlan: jest.fn(),
  deleteNutritionPlan: jest.fn(),
  updateNutritionPlan: jest.fn(),
  getNutritionPlanById: jest.fn(async () => samplePlan),
  writePlansListCache: jest.fn(async (list: unknown) => {
    mockMemory.set("@nutrition_plans_list_v1", JSON.stringify(list));
  }),
  writeActivePlanCache: jest.fn(async (plan: unknown) => {
    mockMemory.set("@nutrition_plan_active_v1", JSON.stringify(plan));
  }),
  writeLastPlanDetailCache: jest.fn(async (plan: { id: string }) => {
    mockMemory.set(
      "@nutrition_plan_last_detail_v1",
      JSON.stringify({ planId: plan.id, plan, cachedAt: Date.now() })
    );
  }),
}));

jest.mock("../autoSyncService", () => ({
  processSyncQueue: jest.fn(async () => ({ success: 0, failed: 0 })),
}));

describe("offlineNutritionPlansService", () => {
  beforeEach(() => {
    mockMemory.clear();
    mockMemory.set(
      NUTRITION_PLANS_LIST_KEY,
      JSON.stringify([
        {
          id: "plan-1",
          userId: "u1",
          name: "Plan test",
          status: "draft",
          durationDays: 7,
          macroSnapshot: null,
          avgDailyCalories: 2000,
          avgDailyProtein: 150,
          avgDailyCarbs: 200,
          avgDailyFat: 60,
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
        },
      ])
    );
    mockMemory.set(
      NUTRITION_PLAN_LAST_DETAIL_KEY,
      JSON.stringify({
        planId: "plan-1",
        plan: samplePlan,
        cachedAt: Date.now(),
      })
    );
    (AsyncStorage.getItem as jest.Mock).mockImplementation(async (key: string) =>
      mockMemory.has(key) ? mockMemory.get(key)! : null
    );
    (AsyncStorage.setItem as jest.Mock).mockImplementation(
      async (key: string, value: string) => {
        mockMemory.set(key, value);
      }
    );
    (AsyncStorage.removeItem as jest.Mock).mockImplementation(async (key: string) => {
      mockMemory.delete(key);
    });
  });

  it("activates plan offline and queues ACTIVATE_NUTRITION_PLAN", async () => {
    const activated = await activateNutritionPlanOffline("plan-1");
    expect(activated.status).toBe("active");
    expect(JSON.parse(mockMemory.get(NUTRITION_PLAN_ACTIVE_KEY)!).id).toBe(
      "plan-1"
    );

    const queue = await getPendingOperations();
    expect(queue.some((op) => op.type === "ACTIVATE_NUTRITION_PLAN")).toBe(true);
  });

  it("updates plan offline and coalesces UPDATE_NUTRITION_PLAN", async () => {
    await updateNutritionPlanOffline("plan-1", { name: "Nuevo nombre" });
    await updateNutritionPlanOffline("plan-1", { name: "Nombre final" });

    const last = JSON.parse(mockMemory.get(NUTRITION_PLAN_LAST_DETAIL_KEY)!);
    expect(last.plan.name).toBe("Nombre final");

    const queue = await getPendingOperations();
    const updates = queue.filter((op) => op.type === "UPDATE_NUTRITION_PLAN");
    expect(updates).toHaveLength(1);
    expect((updates[0].payload as { name: string }).name).toBe("Nombre final");
  });

  it("deletes plan offline and queues DELETE_NUTRITION_PLAN", async () => {
    await deleteNutritionPlanOffline("plan-1");
    const list = JSON.parse(mockMemory.get(NUTRITION_PLANS_LIST_KEY) ?? "[]");
    expect(list).toHaveLength(0);
    expect(mockMemory.has(NUTRITION_PLAN_LAST_DETAIL_KEY)).toBe(false);

    const queue = await getPendingOperations();
    expect(queue.some((op) => op.type === "DELETE_NUTRITION_PLAN")).toBe(true);
  });
});
