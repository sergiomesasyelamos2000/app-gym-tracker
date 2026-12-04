import type {
  GenerateNutritionPlanRequestDto as GenerateNutritionPlanRequest,
  NutritionPlanListItemDto as NutritionPlanListItem,
  NutritionPlanResponseDto as NutritionPlan,
  UpdateNutritionPlanDto as UpdateNutritionPlanRequest,
} from "@sergiomesasyelamos2000/shared";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { apiFetch } from "../../../api/client";
import {
  NUTRITION_PLANS_LIST_KEY,
  NUTRITION_PLAN_ACTIVE_KEY,
  NUTRITION_PLAN_LAST_DETAIL_KEY,
} from "../../../services/nutritionOfflineKeys";
import type { CaughtError } from "../../../types";

const PLAN_GENERATION_TIMEOUT_MS = 240000;

type LastDetailCache = {
  planId: string;
  plan: NutritionPlan;
  cachedAt: number;
};

/** Strip client userId — API identity comes from JWT. */
function omitUserId<T extends object>(payload: T): Omit<T, "userId"> {
  const { userId: _ignored, ...rest } = payload as T & { userId?: string };
  return rest;
}

async function readJson<T>(key: string): Promise<T | null> {
  try {
    const raw = await AsyncStorage.getItem(key);
    if (raw == null) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

async function writeJson(key: string, value: unknown): Promise<void> {
  await AsyncStorage.setItem(key, JSON.stringify(value));
}

export async function writePlansListCache(
  plans: NutritionPlanListItem[]
): Promise<void> {
  await writeJson(NUTRITION_PLANS_LIST_KEY, plans);
}

export async function writeActivePlanCache(
  plan: NutritionPlan | null
): Promise<void> {
  await writeJson(NUTRITION_PLAN_ACTIVE_KEY, plan);
}

export async function writeLastPlanDetailCache(
  plan: NutritionPlan
): Promise<void> {
  const payload: LastDetailCache = {
    planId: plan.id,
    plan,
    cachedAt: Date.now(),
  };
  await writeJson(NUTRITION_PLAN_LAST_DETAIL_KEY, payload);
}

export async function refreshPlansCaches(): Promise<void> {
  try {
    const [list, active] = await Promise.all([
      apiFetch<NutritionPlanListItem[]>("nutrition/plans", { method: "GET" }),
      apiFetch<NutritionPlan | null>("nutrition/plans/active", {
        method: "GET",
      }),
    ]);
    await writePlansListCache(list);
    await writeActivePlanCache(active);
  } catch (error) {
    console.warn("[NutritionPlans] refreshPlansCaches failed:", error);
  }
}

export async function getNutritionPlans(
  _userId?: string
): Promise<NutritionPlanListItem[]> {
  const cached = await readJson<NutritionPlanListItem[]>(NUTRITION_PLANS_LIST_KEY);
  const networkPromise = apiFetch<NutritionPlanListItem[]>("nutrition/plans", {
    method: "GET",
  })
    .then(async (list) => {
      await writePlansListCache(list);
      return list;
    })
    .catch((error: CaughtError) => {
      console.warn("[NutritionPlans] list refresh failed:", error);
      return null;
    });

  if (cached) {
    void networkPromise;
    return cached;
  }

  const fresh = await networkPromise;
  return fresh ?? [];
}

export async function getActiveNutritionPlan(
  _userId?: string
): Promise<NutritionPlan | null> {
  const raw = await AsyncStorage.getItem(NUTRITION_PLAN_ACTIVE_KEY);
  const networkPromise = apiFetch<NutritionPlan | null>(
    "nutrition/plans/active",
    { method: "GET" }
  )
    .then(async (plan) => {
      await writeActivePlanCache(plan);
      return plan;
    })
    .catch((error: CaughtError) => {
      console.warn("[NutritionPlans] active refresh failed:", error);
      return undefined;
    });

  if (raw != null) {
    void networkPromise;
    try {
      return JSON.parse(raw) as NutritionPlan | null;
    } catch {
      // fall through to network
    }
  }

  const fresh = await networkPromise;
  return fresh === undefined ? null : fresh;
}

export async function getNutritionPlanById(
  planId: string,
  _userId?: string
): Promise<NutritionPlan> {
  const last = await readJson<LastDetailCache>(NUTRITION_PLAN_LAST_DETAIL_KEY);
  const networkPromise = apiFetch<NutritionPlan>(`nutrition/plans/${planId}`, {
    method: "GET",
  })
    .then(async (plan) => {
      await writeLastPlanDetailCache(plan);
      return plan;
    })
    .catch((error: CaughtError) => {
      console.warn("[NutritionPlans] detail refresh failed:", error);
      return null;
    });

  if (last?.planId === planId) {
    void networkPromise;
    return last.plan;
  }

  const fresh = await networkPromise;
  if (fresh) return fresh;

  throw new Error("No se pudo cargar el plan de nutrición");
}

export async function generateNutritionPlan(
  request: Omit<GenerateNutritionPlanRequest, "userId"> & {
    userId?: string;
  }
): Promise<NutritionPlan> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    controller.abort();
  }, PLAN_GENERATION_TIMEOUT_MS);

  try {
    const plan = await apiFetch<NutritionPlan>("nutrition/plans/generate", {
      method: "POST",
      body: JSON.stringify(omitUserId({ ...request })),
      signal: controller.signal,
    });
    await writeLastPlanDetailCache(plan);
    void refreshPlansCaches();
    return plan;
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function updateNutritionPlan(
  planId: string,
  updates: UpdateNutritionPlanRequest
): Promise<NutritionPlan> {
  const plan = await apiFetch<NutritionPlan>(`nutrition/plans/${planId}`, {
    method: "PUT",
    body: JSON.stringify(omitUserId({ ...updates })),
  });
  await writeLastPlanDetailCache(plan);
  void refreshPlansCaches();
  return plan;
}

export async function activateNutritionPlan(
  planId: string,
  _userId?: string
): Promise<NutritionPlan> {
  const plan = await apiFetch<NutritionPlan>(
    `nutrition/plans/${planId}/activate`,
    {
      method: "PUT",
    }
  );
  await writeActivePlanCache(plan);
  await writeLastPlanDetailCache(plan);
  void refreshPlansCaches();
  return plan;
}

export async function deleteNutritionPlan(
  planId: string,
  _userId?: string
): Promise<void> {
  await apiFetch<void>(`nutrition/plans/${planId}`, {
    method: "DELETE",
  });
  const last = await readJson<LastDetailCache>(NUTRITION_PLAN_LAST_DETAIL_KEY);
  if (last?.planId === planId) {
    await AsyncStorage.removeItem(NUTRITION_PLAN_LAST_DETAIL_KEY);
  }
  void refreshPlansCaches();
}
