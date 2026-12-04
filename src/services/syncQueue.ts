import AsyncStorage from "@react-native-async-storage/async-storage";
import NetInfo from "@react-native-community/netinfo";
import type {
  CreateCustomMealDto,
  CreateCustomProductDto,
  CreateFoodEntryDto,
  FavoriteProductResponseDto,
  RoutineLayoutRequestDto,
  RoutineRequestDto,
  RoutineSessionEntity,
  ShoppingListItem,
  UpdateCustomMealDto,
  UpdateCustomProductDto,
  UpdateFoodEntryDto,
  UpdateNutritionPlanDto,
  UpdateUserNutritionProfileDto,
  UserMacroGoals,
  UserNutritionProfileResponseDto,
} from "@sergiomesasyelamos2000/shared";

export const SYNC_QUEUE_KEY = "@sync_queue";
/** Ops that exhausted retries — kept for diagnostics, not reprocessed. */
export const SYNC_DEAD_LETTER_KEY = "@sync_dead_letter";
const MAX_DEAD_LETTER_ENTRIES = 50;

export type SyncOperationType =
  | "CREATE_ROUTINE"
  | "UPDATE_ROUTINE"
  | "DELETE_ROUTINE"
  | "CREATE_SESSION"
  | "CREATE_FOLDER"
  | "RENAME_FOLDER"
  | "DELETE_FOLDER"
  | "UPSERT_LAYOUT"
  | "CREATE_FOOD_ENTRY"
  | "UPDATE_FOOD_ENTRY"
  | "DELETE_FOOD_ENTRY"
  | "CREATE_CUSTOM_PRODUCT"
  | "UPDATE_CUSTOM_PRODUCT"
  | "DELETE_CUSTOM_PRODUCT"
  | "CREATE_CUSTOM_MEAL"
  | "UPDATE_CUSTOM_MEAL"
  | "DELETE_CUSTOM_MEAL"
  | "ADD_FAVORITE"
  | "REMOVE_FAVORITE"
  | "CREATE_SHOPPING_ITEM"
  | "UPDATE_SHOPPING_ITEM"
  | "DELETE_SHOPPING_ITEM"
  | "TOGGLE_SHOPPING_PURCHASED"
  | "CLEAR_SHOPPING_PURCHASED"
  | "CLEAR_SHOPPING_ALL"
  | "CREATE_USER_PROFILE"
  | "UPDATE_USER_PROFILE"
  | "UPDATE_MACRO_GOALS"
  | "UPDATE_NUTRITION_PLAN"
  | "ACTIVATE_NUTRITION_PLAN"
  | "DELETE_NUTRITION_PLAN";

export const NUTRITION_SYNC_OPERATION_TYPES: readonly SyncOperationType[] = [
  "CREATE_FOOD_ENTRY",
  "UPDATE_FOOD_ENTRY",
  "DELETE_FOOD_ENTRY",
  "CREATE_CUSTOM_PRODUCT",
  "UPDATE_CUSTOM_PRODUCT",
  "DELETE_CUSTOM_PRODUCT",
  "CREATE_CUSTOM_MEAL",
  "UPDATE_CUSTOM_MEAL",
  "DELETE_CUSTOM_MEAL",
  "ADD_FAVORITE",
  "REMOVE_FAVORITE",
  "CREATE_SHOPPING_ITEM",
  "UPDATE_SHOPPING_ITEM",
  "DELETE_SHOPPING_ITEM",
  "TOGGLE_SHOPPING_PURCHASED",
  "CLEAR_SHOPPING_PURCHASED",
  "CLEAR_SHOPPING_ALL",
  "CREATE_USER_PROFILE",
  "UPDATE_USER_PROFILE",
  "UPDATE_MACRO_GOALS",
  "UPDATE_NUTRITION_PLAN",
  "ACTIVATE_NUTRITION_PLAN",
  "DELETE_NUTRITION_PLAN",
] as const;

export const ROUTINE_SYNC_OPERATION_TYPES: readonly SyncOperationType[] = [
  "CREATE_ROUTINE",
  "UPDATE_ROUTINE",
  "DELETE_ROUTINE",
  "CREATE_SESSION",
  "CREATE_FOLDER",
  "RENAME_FOLDER",
  "DELETE_FOLDER",
  "UPSERT_LAYOUT",
] as const;

export type OperationPayload =
  | { type: "CREATE_ROUTINE"; data: RoutineRequestDto & { id?: string } }
  | { type: "UPDATE_ROUTINE"; data: { id: string; routine: RoutineRequestDto } }
  | { type: "DELETE_ROUTINE"; data: { id: string } }
  | {
      type: "CREATE_SESSION";
      data: {
        routineId: string;
        /** Present for new offline saves; optional for legacy queued ops. */
        localSessionId?: string;
        session: Partial<RoutineSessionEntity>;
      };
    }
  | { type: "CREATE_FOLDER"; data: { localId: string; title: string } }
  | { type: "RENAME_FOLDER"; data: { id: string; title: string } }
  | { type: "DELETE_FOLDER"; data: { id: string } }
  | { type: "UPSERT_LAYOUT"; data: RoutineLayoutRequestDto }
  | {
      type: "CREATE_FOOD_ENTRY";
      data: CreateFoodEntryDto & { id?: string };
    }
  | {
      type: "UPDATE_FOOD_ENTRY";
      data: { id: string } & UpdateFoodEntryDto;
    }
  | { type: "DELETE_FOOD_ENTRY"; data: { id: string } }
  | {
      type: "CREATE_CUSTOM_PRODUCT";
      data: CreateCustomProductDto & { id?: string };
    }
  | {
      type: "UPDATE_CUSTOM_PRODUCT";
      data: { id: string } & UpdateCustomProductDto;
    }
  | { type: "DELETE_CUSTOM_PRODUCT"; data: { id: string } }
  | {
      type: "CREATE_CUSTOM_MEAL";
      data: CreateCustomMealDto & { id?: string };
    }
  | {
      type: "UPDATE_CUSTOM_MEAL";
      data: { id: string } & UpdateCustomMealDto;
    }
  | { type: "DELETE_CUSTOM_MEAL"; data: { id: string } }
  | {
      type: "ADD_FAVORITE";
      data: Omit<FavoriteProductResponseDto, "id" | "createdAt"> & {
        id?: string;
        createdAt?: string | Date;
      };
    }
  | { type: "REMOVE_FAVORITE"; data: { productCode: string } }
  | {
      type: "CREATE_SHOPPING_ITEM";
      data: Omit<ShoppingListItem, "id" | "createdAt" | "purchased"> & {
        id?: string;
        purchased?: boolean;
        createdAt?: string | Date;
      };
    }
  | {
      type: "UPDATE_SHOPPING_ITEM";
      data: { id: string } & Partial<ShoppingListItem>;
    }
  | { type: "DELETE_SHOPPING_ITEM"; data: { id: string } }
  | { type: "TOGGLE_SHOPPING_PURCHASED"; data: { id: string } }
  | { type: "CLEAR_SHOPPING_PURCHASED"; data: Record<string, never> }
  | { type: "CLEAR_SHOPPING_ALL"; data: Record<string, never> }
  | {
      type: "CREATE_USER_PROFILE";
      data: Omit<
        UserNutritionProfileResponseDto,
        "id" | "createdAt" | "updatedAt" | "userId"
      > & { userId?: string; id?: string };
    }
  | {
      type: "UPDATE_USER_PROFILE";
      data: UpdateUserNutritionProfileDto;
    }
  | { type: "UPDATE_MACRO_GOALS"; data: UserMacroGoals }
  | {
      type: "UPDATE_NUTRITION_PLAN";
      data: { id: string } & UpdateNutritionPlanDto;
    }
  | { type: "ACTIVATE_NUTRITION_PLAN"; data: { id: string } }
  | { type: "DELETE_NUTRITION_PLAN"; data: { id: string } };

export type PendingOperation = {
  [K in SyncOperationType]: {
    id: string;
    type: K;
    payload: Extract<OperationPayload, { type: K }>["data"];
    timestamp: number;
    retries: number;
  };
}[SyncOperationType];

export type DeadLetterOperation = PendingOperation & {
  abandonedAt: number;
  reason: "max_retries";
};

export function isNutritionSyncOperation(
  op: Pick<PendingOperation, "type">
): boolean {
  return (NUTRITION_SYNC_OPERATION_TYPES as readonly string[]).includes(
    op.type
  );
}

export function isRoutineSyncOperation(
  op: Pick<PendingOperation, "type">
): boolean {
  return (ROUTINE_SYNC_OPERATION_TYPES as readonly string[]).includes(op.type);
}

/**
 * Add operation to sync queue.
 * UPSERT_LAYOUT is coalesced (only the latest layout op is kept).
 * UPDATE_ROUTINE is coalesced per routine id (latest wins).
 */
export async function addToSyncQueue<T extends SyncOperationType>(
  type: T,
  payload: Extract<OperationPayload, { type: T }>["data"]
): Promise<string> {
  const operation = {
    id: `${Date.now()}_${Math.random().toString(36).substring(7)}`,
    type,
    payload,
    timestamp: Date.now(),
    retries: 0,
  } as PendingOperation;

  try {
    const queueStr = await AsyncStorage.getItem(SYNC_QUEUE_KEY);
    let queue: PendingOperation[] = queueStr ? JSON.parse(queueStr) : [];

    if (type === "UPSERT_LAYOUT") {
      queue = queue.filter((op) => op.type !== "UPSERT_LAYOUT");
    }

    if (type === "UPDATE_ROUTINE") {
      const routineId = (payload as { id: string }).id;
      queue = queue.filter(
        (op) =>
          !(
            op.type === "UPDATE_ROUTINE" &&
            (op.payload as { id: string }).id === routineId
          )
      );
    }

    if (type === "UPDATE_SHOPPING_ITEM" || type === "TOGGLE_SHOPPING_PURCHASED") {
      const itemId = (payload as { id: string }).id;
      queue = queue.filter(
        (op) =>
          !(
            (op.type === "UPDATE_SHOPPING_ITEM" ||
              op.type === "TOGGLE_SHOPPING_PURCHASED") &&
            (op.payload as { id: string }).id === itemId
          )
      );
    }

    if (type === "UPDATE_USER_PROFILE") {
      queue = queue.filter((op) => op.type !== "UPDATE_USER_PROFILE");
    }

    if (type === "UPDATE_MACRO_GOALS") {
      queue = queue.filter((op) => op.type !== "UPDATE_MACRO_GOALS");
    }

    if (type === "CLEAR_SHOPPING_PURCHASED") {
      queue = queue.filter((op) => op.type !== "CLEAR_SHOPPING_PURCHASED");
    }

    if (type === "CLEAR_SHOPPING_ALL") {
      queue = queue.filter((op) => op.type !== "CLEAR_SHOPPING_ALL");
    }

    if (type === "UPDATE_NUTRITION_PLAN") {
      const planId = (payload as { id: string }).id;
      queue = queue.filter(
        (op) =>
          !(
            op.type === "UPDATE_NUTRITION_PLAN" &&
            (op.payload as { id: string }).id === planId
          )
      );
    }

    if (type === "ACTIVATE_NUTRITION_PLAN") {
      // Latest activate wins globally (only one active plan).
      queue = queue.filter((op) => op.type !== "ACTIVATE_NUTRITION_PLAN");
    }

    queue.push(operation);
    await AsyncStorage.setItem(SYNC_QUEUE_KEY, JSON.stringify(queue));
    return operation.id;
  } catch (error) {
    console.error("[SyncQueue] Failed to add operation:", error);
    throw error;
  }
}

/**
 * Get all pending operations
 */
export async function getPendingOperations(): Promise<PendingOperation[]> {
  try {
    const queueStr = await AsyncStorage.getItem(SYNC_QUEUE_KEY);
    return queueStr ? JSON.parse(queueStr) : [];
  } catch (error) {
    console.error("[SyncQueue] Failed to get queue:", error);
    return [];
  }
}

/**
 * Remove operation from queue
 */
export async function removeFromSyncQueue(operationId: string): Promise<void> {
  try {
    const queue = await getPendingOperations();
    const filtered = queue.filter((op) => op.id !== operationId);
    await AsyncStorage.setItem(SYNC_QUEUE_KEY, JSON.stringify(filtered));
  } catch (error) {
    console.error("[SyncQueue] Failed to remove operation:", error);
  }
}

/**
 * Move an exhausted op out of the live queue into dead-letter storage.
 */
export async function abandonToDeadLetter(
  operation: PendingOperation
): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(SYNC_DEAD_LETTER_KEY);
    const existing: DeadLetterOperation[] = raw ? JSON.parse(raw) : [];
    const entry: DeadLetterOperation = {
      ...operation,
      abandonedAt: Date.now(),
      reason: "max_retries",
    };
    const next = [...existing.filter((op) => op.id !== operation.id), entry].slice(
      -MAX_DEAD_LETTER_ENTRIES
    );
    await AsyncStorage.setItem(SYNC_DEAD_LETTER_KEY, JSON.stringify(next));
    await removeFromSyncQueue(operation.id);
  } catch (error) {
    console.error("[SyncQueue] Failed to abandon operation:", error);
    // Still drop from live queue so sync is not blocked forever.
    await removeFromSyncQueue(operation.id);
  }
}

export async function getDeadLetterOperations(): Promise<DeadLetterOperation[]> {
  try {
    const raw = await AsyncStorage.getItem(SYNC_DEAD_LETTER_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (error) {
    console.error("[SyncQueue] Failed to read dead letter:", error);
    return [];
  }
}

export async function clearDeadLetter(): Promise<void> {
  try {
    await AsyncStorage.removeItem(SYNC_DEAD_LETTER_KEY);
  } catch (error) {
    console.error("[SyncQueue] Failed to clear dead letter:", error);
  }
}

/**
 * Drop queue ops that match a predicate (e.g. cancel CREATE for a deleted local entity).
 */
export async function filterSyncQueue(
  keep: (op: PendingOperation) => boolean
): Promise<void> {
  const queue = await getPendingOperations();
  await AsyncStorage.setItem(
    SYNC_QUEUE_KEY,
    JSON.stringify(queue.filter(keep))
  );
}

/**
 * Check if device is online
 */
export async function isOnline(): Promise<boolean> {
  const state = await NetInfo.fetch();
  // Treat null isInternetReachable as "maybe online" when connected (common on iOS).
  return (
    state.isConnected === true &&
    (state.isInternetReachable === true || state.isInternetReachable == null)
  );
}

/**
 * Get pending operations count
 */
export async function getPendingCount(): Promise<number> {
  const queue = await getPendingOperations();
  return queue.length;
}
