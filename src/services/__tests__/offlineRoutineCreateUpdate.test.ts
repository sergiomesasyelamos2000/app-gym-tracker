import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  addToSyncQueue,
  getPendingOperations,
} from "../syncQueue";
import {
  saveRoutineOffline,
  updateRoutineOffline,
} from "../offlineRoutineService";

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

jest.mock("../../features/routine/services/routineService", () => ({
  createRoutineFolder: jest.fn(),
  deleteRoutine: jest.fn(),
  deleteRoutineFolder: jest.fn(),
  renameRoutineFolder: jest.fn(),
  saveRoutine: jest.fn(),
  saveRoutineLayout: jest.fn(),
  saveRoutineSession: jest.fn(),
  updateRoutineById: jest.fn(),
  upsertRoutineSessionCaches: jest.fn(),
}));

const mockProcessSyncQueue = jest.fn(async () => ({ success: 0, failed: 0 }));
jest.mock("../autoSyncService", () => ({
  processSyncQueue: (...args: unknown[]) => mockProcessSyncQueue(...args),
}));

const baseRoutine = {
  title: "Push",
  description: "",
  exercises: [
    {
      name: "Bench",
      sets: [{ reps: 8, weight: 60, completed: false }],
      restSeconds: "90",
      order: 1,
    },
  ],
};

describe("offline routine create/update queue wiring", () => {
  const memory = new Map<string, string>();

  beforeEach(() => {
    memory.clear();
    mockProcessSyncQueue.mockClear();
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
  });

  it("queues CREATE_ROUTINE with local id and kicks sync", async () => {
    const saved = await saveRoutineOffline(baseRoutine as any);
    expect(saved.id.startsWith("local_")).toBe(true);
    expect((saved as { _isPending?: boolean })._isPending).toBe(true);

    const ops = await getPendingOperations();
    expect(ops).toHaveLength(1);
    expect(ops[0].type).toBe("CREATE_ROUTINE");
    expect((ops[0].payload as { id?: string }).id).toBe(saved.id);
    expect(mockProcessSyncQueue).toHaveBeenCalled();
  });

  it("folds local edits into pending CREATE instead of UPDATE", async () => {
    const saved = await saveRoutineOffline(baseRoutine as any);
    await updateRoutineOffline(saved.id, {
      ...baseRoutine,
      title: "Push v2",
    } as any);

    const ops = await getPendingOperations();
    expect(ops).toHaveLength(1);
    expect(ops[0].type).toBe("CREATE_ROUTINE");
    expect((ops[0].payload as { id?: string; title?: string }).id).toBe(
      saved.id
    );
    expect((ops[0].payload as { title?: string }).title).toBe("Push v2");
  });

  it("coalesces repeated UPDATE_ROUTINE for the same id", async () => {
    await addToSyncQueue("UPDATE_ROUTINE", {
      id: "server-1",
      routine: { ...baseRoutine, title: "A" } as any,
    });
    await addToSyncQueue("UPDATE_ROUTINE", {
      id: "server-1",
      routine: { ...baseRoutine, title: "B" } as any,
    });

    const ops = await getPendingOperations();
    const updates = ops.filter((op) => op.type === "UPDATE_ROUTINE");
    expect(updates).toHaveLength(1);
    expect((updates[0].payload as { routine: { title: string } }).routine.title).toBe(
      "B"
    );
  });
});
