import type {
  GenerateNutritionPlanRequestDto as GenerateNutritionPlanRequest,
  NutritionPlanListItemDto as NutritionPlanListItem,
  NutritionPlanResponseDto as NutritionPlan,
  UpdateNutritionPlanDto as UpdateNutritionPlanRequest,
} from "@sergiomesasyelamos2000/shared";
import { apiFetch } from "../../../api/client";

const PLAN_GENERATION_TIMEOUT_MS = 240000;

/** Strip client userId — API identity comes from JWT. */
function omitUserId<T extends object>(payload: T): Omit<T, "userId"> {
  const { userId: _ignored, ...rest } = payload as T & { userId?: string };
  return rest;
}

export async function getNutritionPlans(
  _userId?: string
): Promise<NutritionPlanListItem[]> {
  return apiFetch<NutritionPlanListItem[]>("nutrition/plans", {
    method: "GET",
  });
}

export async function getActiveNutritionPlan(
  _userId?: string
): Promise<NutritionPlan | null> {
  return apiFetch<NutritionPlan | null>("nutrition/plans/active", {
    method: "GET",
  });
}

export async function getNutritionPlanById(
  planId: string,
  _userId?: string
): Promise<NutritionPlan> {
  return apiFetch<NutritionPlan>(`nutrition/plans/${planId}`, {
    method: "GET",
  });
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
    return await apiFetch<NutritionPlan>("nutrition/plans/generate", {
      method: "POST",
      body: JSON.stringify(omitUserId({ ...request })),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function updateNutritionPlan(
  planId: string,
  updates: UpdateNutritionPlanRequest
): Promise<NutritionPlan> {
  return apiFetch<NutritionPlan>(`nutrition/plans/${planId}`, {
    method: "PUT",
    body: JSON.stringify(omitUserId({ ...updates })),
  });
}

export async function activateNutritionPlan(
  planId: string,
  _userId?: string
): Promise<NutritionPlan> {
  return apiFetch<NutritionPlan>(`nutrition/plans/${planId}/activate`, {
    method: "PUT",
  });
}

export async function deleteNutritionPlan(
  planId: string,
  _userId?: string
): Promise<void> {
  return apiFetch<void>(`nutrition/plans/${planId}`, {
    method: "DELETE",
  });
}
