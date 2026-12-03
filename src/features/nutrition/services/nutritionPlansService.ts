import type {
  GenerateNutritionPlanRequestDto as GenerateNutritionPlanRequest,
  NutritionPlanListItemDto as NutritionPlanListItem,
  NutritionPlanResponseDto as NutritionPlan,
  UpdateNutritionPlanDto as UpdateNutritionPlanRequest,
} from "@sergiomesasyelamos2000/shared";
import { apiFetch } from "../../../api/client";
import { getCurrentUserId } from "./nutritionService";

const PLAN_GENERATION_TIMEOUT_MS = 240000;

/** Strip client userId — API identity comes from JWT. */
function omitUserId<T extends object>(payload: T): Omit<T, "userId"> {
  const { userId: _ignored, ...rest } = payload as T & { userId?: string };
  return rest;
}

export async function getNutritionPlans(
  userId?: string
): Promise<NutritionPlanListItem[]> {
  const id = userId || getCurrentUserId();
  return apiFetch<NutritionPlanListItem[]>(`nutrition/plans/${id}`, {
    method: "GET",
  });
}

export async function getActiveNutritionPlan(
  userId?: string
): Promise<NutritionPlan | null> {
  const id = userId || getCurrentUserId();
  return apiFetch<NutritionPlan | null>(`nutrition/plans/${id}/active`, {
    method: "GET",
  });
}

export async function getNutritionPlanById(
  planId: string,
  userId?: string
): Promise<NutritionPlan> {
  const id = userId || getCurrentUserId();
  return apiFetch<NutritionPlan>(`nutrition/plans/${id}/${planId}`, {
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
