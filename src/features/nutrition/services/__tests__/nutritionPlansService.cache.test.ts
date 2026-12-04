import AsyncStorage from "@react-native-async-storage/async-storage";
import { apiFetch } from "../../../../api/client";
import {
  NUTRITION_PLANS_LIST_KEY,
  NUTRITION_PLAN_ACTIVE_KEY,
  NUTRITION_PLAN_LAST_DETAIL_KEY,
} from "../../../../services/nutritionOfflineKeys";
import {
  getActiveNutritionPlan,
  getNutritionPlanById,
  getNutritionPlans,
} from "../nutritionPlansService";

jest.mock("../../../../api/client", () => ({
  apiFetch: jest.fn(),
}));

const mockedApiFetch = apiFetch as jest.MockedFunction<typeof apiFetch>;

describe("nutritionPlansService read cache", () => {
  const memory = new Map<string, string>();

  beforeEach(() => {
    memory.clear();
    mockedApiFetch.mockReset();
    (AsyncStorage.getItem as jest.Mock).mockImplementation(async (key: string) =>
      memory.has(key) ? memory.get(key)! : null
    );
    (AsyncStorage.setItem as jest.Mock).mockImplementation(
      async (key: string, value: string) => {
        memory.set(key, value);
      }
    );
    (AsyncStorage.removeItem as jest.Mock).mockImplementation(async (key: string) => {
      memory.delete(key);
    });
  });

  it("returns cached plan list without awaiting network", async () => {
    memory.set(
      NUTRITION_PLANS_LIST_KEY,
      JSON.stringify([{ id: "p1", name: "Cached plan" }])
    );
    mockedApiFetch.mockResolvedValue([{ id: "p1", name: "Fresh plan" }]);

    const result = await getNutritionPlans("u1");
    expect(result[0].name).toBe("Cached plan");
    expect(mockedApiFetch).toHaveBeenCalled();
  });

  it("returns cached null active plan", async () => {
    memory.set(NUTRITION_PLAN_ACTIVE_KEY, "null");
    mockedApiFetch.mockResolvedValue(null);

    const result = await getActiveNutritionPlan("u1");
    expect(result).toBeNull();
  });

  it("returns last-detail cache hit immediately", async () => {
    memory.set(
      NUTRITION_PLAN_LAST_DETAIL_KEY,
      JSON.stringify({
        planId: "plan-1",
        plan: { id: "plan-1", name: "Detail cached" },
        cachedAt: Date.now(),
      })
    );
    mockedApiFetch.mockResolvedValue({ id: "plan-1", name: "Detail fresh" });

    const result = await getNutritionPlanById("plan-1");
    expect(result.name).toBe("Detail cached");
  });
});
