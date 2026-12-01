import type {
  ChatDiaryFoodItem,
  ChatPlanDaysTarget,
  MealType,
  NutritionPlanData,
  NutritionPlanDay,
  NutritionPlanFoodItem,
  NutritionPlanResponse,
} from "@sergiomesasyelamos2000/shared";

const DEFAULT_MEAL_TYPE: MealType = "snack";

function resolveTargetDayIndexes(
  days: NutritionPlanDay[],
  planDays: ChatPlanDaysTarget | undefined
): number[] {
  const target = planDays ?? "all";

  if (Array.isArray(target)) {
    const valid = new Set(days.map((day) => day.dayIndex));
    return target.filter((index) => valid.has(index));
  }

  if (target === "training") {
    return days.filter((day) => day.isTrainingDay).map((day) => day.dayIndex);
  }

  if (target === "rest") {
    return days.filter((day) => !day.isTrainingDay).map((day) => day.dayIndex);
  }

  return days.map((day) => day.dayIndex);
}

function toPlanFoodItem(food: ChatDiaryFoodItem): NutritionPlanFoodItem {
  const quantity = Math.max(
    1,
    Math.round(Number(food.quantity ?? food.servingSize ?? 100))
  );

  return {
    name: food.name,
    quantity,
    unit: food.unit || "gram",
    calories: Math.max(0, Math.round(Number(food.calories || 0))),
    protein: Math.max(0, Number(food.proteins || 0)),
    carbs: Math.max(0, Number(food.carbs || 0)),
    fat: Math.max(0, Number(food.fats || 0)),
  };
}

function ensureMeal(
  day: NutritionPlanDay,
  mealType: MealType
): NutritionPlanDay {
  const existing = day.meals.find((meal) => meal.mealType === mealType);
  if (existing) return day;

  return {
    ...day,
    meals: [
      ...day.meals,
      {
        mealType,
        name: mealType,
        foods: [],
        totals: { calories: 0, protein: 0, carbs: 0, fat: 0 },
      },
    ],
  };
}

export function appendFoodToNutritionPlan(
  plan: NutritionPlanResponse,
  food: ChatDiaryFoodItem
): { planData: NutritionPlanData; daysUpdated: number } {
  const mealType = food.mealType || DEFAULT_MEAL_TYPE;
  const planFood = toPlanFoodItem(food);
  const targetIndexes = new Set(
    resolveTargetDayIndexes(plan.planData.days, food.planDays)
  );

  if (targetIndexes.size === 0) {
    return { planData: plan.planData, daysUpdated: 0 };
  }

  let daysUpdated = 0;
  const days = plan.planData.days.map((day) => {
    if (!targetIndexes.has(day.dayIndex)) return day;

    const withMeal = ensureMeal(day, mealType);
    const meals = withMeal.meals.map((meal) => {
      if (meal.mealType !== mealType) return meal;
      daysUpdated += 1;
      return {
        ...meal,
        foods: [...meal.foods, planFood],
      };
    });

    return { ...withMeal, meals };
  });

  return {
    planData: {
      ...plan.planData,
      days,
    },
    daysUpdated,
  };
}

export function describePlanDaysTarget(
  planDays: ChatPlanDaysTarget | undefined
): string {
  if (!planDays || planDays === "all") return "todos los días";
  if (planDays === "training") return "días de entreno";
  if (planDays === "rest") return "días de descanso";
  if (Array.isArray(planDays)) {
    return `días ${planDays.map((d) => d + 1).join(", ")}`;
  }
  return "días seleccionados";
}
