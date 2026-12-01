import type { NutritionPlanResponse } from "@sergiomesasyelamos2000/shared";
import { appendFoodToNutritionPlan } from "../appendFoodToNutritionPlan";

const basePlan = (): NutritionPlanResponse => ({
  id: "plan-1",
  userId: "user-1",
  name: "Plan test",
  status: "active",
  durationDays: 2,
  planData: {
    version: 1,
    dailyTargets: { calories: 2500, protein: 160, carbs: 250, fat: 70 },
    days: [
      {
        dayIndex: 0,
        label: "Entreno",
        isTrainingDay: true,
        meals: [
          {
            mealType: "lunch",
            name: "Comida",
            foods: [],
            totals: { calories: 0, protein: 0, carbs: 0, fat: 0 },
          },
        ],
        dailyTotals: { calories: 0, protein: 0, carbs: 0, fat: 0 },
      },
      {
        dayIndex: 1,
        label: "Descanso",
        isTrainingDay: false,
        meals: [
          {
            mealType: "lunch",
            name: "Comida",
            foods: [],
            totals: { calories: 0, protein: 0, carbs: 0, fat: 0 },
          },
        ],
        dailyTotals: { calories: 0, protein: 0, carbs: 0, fat: 0 },
      },
    ],
  },
  macroSnapshot: null,
  avgDailyCalories: 2500,
  avgDailyProtein: 160,
  avgDailyCarbs: 250,
  avgDailyFat: 70,
  createdAt: "2026-12-01",
  updatedAt: "2026-12-01",
});

describe("appendFoodToNutritionPlan", () => {
  it("appends only to training days when planDays is training", () => {
    const { planData, daysUpdated } = appendFoodToNutritionPlan(basePlan(), {
      name: "Pollo",
      mealType: "lunch",
      calories: 200,
      proteins: 30,
      carbs: 0,
      fats: 5,
      quantity: 150,
      planDays: "training",
    });

    expect(daysUpdated).toBe(1);
    expect(planData.days[0].meals[0].foods).toHaveLength(1);
    expect(planData.days[1].meals[0].foods).toHaveLength(0);
    expect(planData.days[0].meals[0].foods[0].protein).toBe(30);
  });

  it("creates missing meal type when needed", () => {
    const { planData, daysUpdated } = appendFoodToNutritionPlan(basePlan(), {
      name: "Yogur",
      mealType: "snack",
      planDays: [1],
      calories: 120,
      proteins: 10,
      carbs: 8,
      fats: 3,
    });

    expect(daysUpdated).toBe(1);
    const snack = planData.days[1].meals.find((m) => m.mealType === "snack");
    expect(snack?.foods).toHaveLength(1);
  });
});
