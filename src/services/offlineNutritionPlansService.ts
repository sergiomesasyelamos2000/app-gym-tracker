/**
 * Offline writes for nutrition plans (Hevy-style).
 * Generate stays online-only (AI). Activate / update / delete queue + local cache.
 */

import type {
  NutritionPlanListItemDto,
  NutritionPlanResponseDto,
  UpdateNutritionPlanDto,
} from "@sergiomesasyelamos2000/shared";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  activateNutritionPlan as apiActivateNutritionPlan,
  deleteNutritionPlan as apiDeleteNutritionPlan,
  getNutritionPlanById,
  updateNutritionPlan as apiUpdateNutritionPlan,
  writeActivePlanCache,
  writeLastPlanDetailCache,
  writePlansListCache,
} from "../features/nutrition/services/nutritionPlansService";
import {
  NUTRITION_PLANS_LIST_KEY,
  NUTRITION_PLAN_ACTIVE_KEY,
  NUTRITION_PLAN_LAST_DETAIL_KEY,
} from "./nutritionOfflineKeys";
import { addToSyncQueue, filterSyncQueue, isOnline } from "./syncQueue";

function kickSync(): void {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const autoSync = require("./autoSyncService") as {
      processSyncQueue?: () => Promise<unknown>;
    };
    if (typeof autoSync.processSyncQueue === "function") {
      void autoSync.processSyncQueue();
    }
  } catch (error) {
    console.warn("[OfflineNutritionPlans] kickSync failed:", error);
  }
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

async function readPlansList(): Promise<NutritionPlanListItemDto[]> {
  const list = await readJson<NutritionPlanListItemDto[]>(NUTRITION_PLANS_LIST_KEY);
  return Array.isArray(list) ? list : [];
}

async function readActivePlan(): Promise<NutritionPlanResponseDto | null> {
  return readJson<NutritionPlanResponseDto | null>(NUTRITION_PLAN_ACTIVE_KEY);
}

type LastDetailCache = {
  planId: string;
  plan: NutritionPlanResponseDto;
  cachedAt: number;
};

async function readLastDetail(): Promise<LastDetailCache | null> {
  return readJson<LastDetailCache>(NUTRITION_PLAN_LAST_DETAIL_KEY);
}

function toListItem(plan: NutritionPlanResponseDto): NutritionPlanListItemDto {
  const { planData: _omit, ...rest } = plan;
  return rest;
}

async function applyLocalActivate(
  plan: NutritionPlanResponseDto
): Promise<NutritionPlanResponseDto> {
  const activated: NutritionPlanResponseDto = {
    ...plan,
    status: "active",
    updatedAt: new Date().toISOString(),
  };
  const list = await readPlansList();
  const nextList = list.map((item) => {
    if (item.id === activated.id) {
      return { ...item, status: "active" as const, updatedAt: activated.updatedAt };
    }
    if (item.status === "active") {
      return { ...item, status: "archived" as const };
    }
    return item;
  });
  if (!nextList.some((item) => item.id === activated.id)) {
    nextList.unshift(toListItem(activated));
  }
  await writePlansListCache(nextList);
  await writeActivePlanCache(activated);
  await writeLastPlanDetailCache(activated);
  return activated;
}

async function applyLocalUpdate(
  planId: string,
  updates: UpdateNutritionPlanDto,
  base?: NutritionPlanResponseDto | null
): Promise<NutritionPlanResponseDto> {
  const last = await readLastDetail();
  const active = await readActivePlan();
  const current =
    base ||
    (last?.planId === planId ? last.plan : null) ||
    (active?.id === planId ? active : null);

  if (!current) {
    throw new Error("No hay una copia local del plan para actualizar");
  }

  const updated: NutritionPlanResponseDto = {
    ...current,
    ...updates,
    id: planId,
    planData: updates.planData ?? current.planData,
    updatedAt: new Date().toISOString(),
  };

  const list = await readPlansList();
  await writePlansListCache(
    list.map((item) =>
      item.id === planId
        ? {
            ...item,
            name: updated.name,
            description: updated.description,
            status: updated.status,
            durationDays: updated.durationDays,
            updatedAt: updated.updatedAt,
          }
        : item
    )
  );

  if (active?.id === planId) {
    await writeActivePlanCache(updated);
  }
  await writeLastPlanDetailCache(updated);
  return updated;
}

async function applyLocalDelete(planId: string): Promise<void> {
  const list = await readPlansList();
  await writePlansListCache(list.filter((item) => item.id !== planId));

  const active = await readActivePlan();
  if (active?.id === planId) {
    await writeActivePlanCache(null);
  }

  const last = await readLastDetail();
  if (last?.planId === planId) {
    await AsyncStorage.removeItem(NUTRITION_PLAN_LAST_DETAIL_KEY);
  }
}

export async function updateNutritionPlanOffline(
  planId: string,
  updates: UpdateNutritionPlanDto
): Promise<NutritionPlanResponseDto> {
  const online = await isOnline();
  if (online) {
    try {
      const saved = await apiUpdateNutritionPlan(planId, updates);
      kickSync();
      return saved;
    } catch {
      // fall through
    }
  }

  const updated = await applyLocalUpdate(planId, updates);
  await addToSyncQueue("UPDATE_NUTRITION_PLAN", { id: planId, ...updates });
  kickSync();
  return updated;
}

export async function activateNutritionPlanOffline(
  planId: string
): Promise<NutritionPlanResponseDto> {
  const online = await isOnline();
  if (online) {
    try {
      const saved = await apiActivateNutritionPlan(planId);
      kickSync();
      return saved;
    } catch {
      // fall through
    }
  }

  let plan: NutritionPlanResponseDto | null = null;
  try {
    plan = await getNutritionPlanById(planId);
  } catch {
    const last = await readLastDetail();
    if (last?.planId === planId) plan = last.plan;
  }
  if (!plan) {
    throw new Error("No se pudo activar el plan sin datos locales");
  }

  const activated = await applyLocalActivate(plan);
  await addToSyncQueue("ACTIVATE_NUTRITION_PLAN", { id: planId });
  kickSync();
  return activated;
}

export async function deleteNutritionPlanOffline(planId: string): Promise<void> {
  const online = await isOnline();
  if (online) {
    try {
      await apiDeleteNutritionPlan(planId);
      kickSync();
      return;
    } catch {
      // fall through
    }
  }

  await applyLocalDelete(planId);

  if (planId.startsWith("local_")) {
    await filterSyncQueue((op) => {
      if (
        op.type === "UPDATE_NUTRITION_PLAN" ||
        op.type === "ACTIVATE_NUTRITION_PLAN" ||
        op.type === "DELETE_NUTRITION_PLAN"
      ) {
        return (op.payload as { id: string }).id !== planId;
      }
      return true;
    });
  } else {
    await addToSyncQueue("DELETE_NUTRITION_PLAN", { id: planId });
  }
  kickSync();
}
