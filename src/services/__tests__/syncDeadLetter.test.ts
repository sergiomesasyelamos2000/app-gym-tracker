import AsyncStorage from "@react-native-async-storage/async-storage";

jest.mock("@react-native-community/netinfo", () => ({
  __esModule: true,
  default: {
    fetch: jest.fn(async () => ({
      isConnected: true,
      isInternetReachable: true,
    })),
    addEventListener: jest.fn(() => jest.fn()),
  },
}));

jest.mock("../../features/nutrition/services/nutritionService", () => ({
  addFavorite: jest.fn(),
  addFoodEntry: jest.fn(),
  createCustomMeal: jest.fn(),
  createCustomProduct: jest.fn(),
  deleteCustomMeal: jest.fn(),
  deleteCustomProduct: jest.fn(),
  deleteFoodEntry: jest.fn(),
  removeFavoriteByProductCode: jest.fn(),
  updateCustomMeal: jest.fn(),
  updateCustomProduct: jest.fn(),
  updateFoodEntry: jest.fn(),
}));

jest.mock("../../features/routine/services/routineService", () => ({
  createRoutineFolder: jest.fn(),
  deleteRoutine: jest.fn(),
  deleteRoutineFolder: jest.fn(),
  removeRoutineSessionFromCaches: jest.fn(),
  renameRoutineFolder: jest.fn(),
  saveRoutine: jest.fn(),
  saveRoutineLayout: jest.fn(),
  saveRoutineSession: jest.fn(),
  updateRoutineById: jest.fn(),
  upsertRoutineSessionCaches: jest.fn(),
}));

import {
  SYNC_DEAD_LETTER_KEY,
  SYNC_QUEUE_KEY,
  abandonToDeadLetter,
  getDeadLetterOperations,
  getPendingOperations,
} from "../syncQueue";
import { processSyncQueue } from "../autoSyncService";
import { useSyncStore } from "../../store/useSyncStore";

describe("sync dead letter", () => {
  const memory = new Map<string, string>();

  beforeEach(() => {
    memory.clear();
    (AsyncStorage.getItem as jest.Mock).mockImplementation(async (key: string) =>
      memory.has(key) ? memory.get(key)! : null
    );
    (AsyncStorage.setItem as jest.Mock).mockImplementation(
      async (key: string, value: string) => {
        memory.set(key, value);
      }
    );
    (AsyncStorage.removeItem as jest.Mock).mockImplementation(
      async (key: string) => {
        memory.delete(key);
      }
    );
    useSyncStore.setState({
      isSyncing: false,
      lastSyncAt: null,
      pendingOperations: 0,
      syncErrors: [],
    });
  });

  it("abandonToDeadLetter removes from live queue and stores diagnostics", async () => {
    const op = {
      id: "op-1",
      type: "DELETE_ROUTINE" as const,
      payload: { id: "r1" },
      timestamp: Date.now(),
      retries: 3,
    };
    memory.set(SYNC_QUEUE_KEY, JSON.stringify([op]));

    await abandonToDeadLetter(op);

    expect(await getPendingOperations()).toHaveLength(0);
    const dead = await getDeadLetterOperations();
    expect(dead).toHaveLength(1);
    expect(dead[0].id).toBe("op-1");
    expect(dead[0].reason).toBe("max_retries");
    expect(dead[0].abandonedAt).toBeGreaterThan(0);
    expect(memory.get(SYNC_DEAD_LETTER_KEY)).toBeTruthy();
  });

  it("processSyncQueue drops exhausted ops silently to dead letter", async () => {
    memory.set(
      SYNC_QUEUE_KEY,
      JSON.stringify([
        {
          id: "dead-1",
          type: "CREATE_FOOD_ENTRY",
          payload: { productCode: "x", productName: "X" },
          timestamp: Date.now(),
          retries: 3,
        },
      ])
    );

    const result = await processSyncQueue();

    expect(result.success).toBe(0);
    expect(await getPendingOperations()).toHaveLength(0);
    expect(await getDeadLetterOperations()).toHaveLength(1);
    expect(useSyncStore.getState().syncErrors.length).toBeGreaterThan(0);
  });
});
