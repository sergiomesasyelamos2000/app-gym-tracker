import type { RoutineResponseDto } from "@sergiomesasyelamos2000/shared";
import {
  buildShareableRoutineJson,
  buildShareableRoutinePayload,
  buildShareableRoutineText,
} from "../shareRoutineService";

const sampleRoutine: RoutineResponseDto = {
  id: "r1",
  title: "Push Day",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  userId: "user-secret",
  routineExercises: [
    {
      id: "re2",
      order: 2,
      restSeconds: "90",
      weightUnit: "kg",
      repsType: "reps",
      notes: [{ id: "n1", text: "Controlar bajada", createdAt: "2026-01-01" }],
      exercise: {
        id: "e2",
        name: "Overhead press",
        muscularGroup: "Shoulders",
      },
      sets: [
        {
          id: "s2",
          order: 1,
          weight: 40,
          reps: 8,
          setType: "normal",
          weightUnit: "kg",
        },
      ],
    },
    {
      id: "re1",
      order: 1,
      weightUnit: "kg",
      repsType: "range",
      exercise: {
        id: "e1",
        name: "Barbell bench press",
        muscularGroup: "Chest",
      },
      sets: [
        {
          id: "s1",
          order: 1,
          weight: 80,
          reps: 0,
          repsMin: 8,
          repsMax: 10,
          setType: "warmup",
          weightUnit: "kg",
          repsType: "range",
        },
      ],
    },
  ],
};

describe("shareRoutineService builders", () => {
  it("builds a portable JSON payload without user ids", () => {
    const payload = buildShareableRoutinePayload(sampleRoutine);
    expect(payload).toMatchObject({
      version: 1,
      type: "routine",
      title: "Push Day",
    });
    expect(payload).not.toHaveProperty("userId");
    expect(payload).not.toHaveProperty("id");
    expect(payload.exercises.map((e) => e.name)).toEqual([
      "Barbell bench press",
      "Overhead press",
    ]);
    expect(payload.exercises[0].sets[0]).toMatchObject({
      weight: 80,
      repsMin: 8,
      repsMax: 10,
      setType: "warmup",
    });
    const parsed = JSON.parse(buildShareableRoutineJson(sampleRoutine));
    expect(parsed.version).toBe(1);
    expect(parsed.type).toBe("routine");
    expect(parsed.title).toBe("Push Day");
    expect(parsed.exercises).toEqual(payload.exercises);
  });

  it("builds readable text for social / email share", () => {
    const text = buildShareableRoutineText(sampleRoutine);
    expect(text).toContain("Push Day");
    expect(text).toContain("1. Barbell bench press (Chest)");
    expect(text).toContain("80 kg × 8-10 reps (warmup)");
    expect(text).toContain("2. Overhead press (Shoulders)");
    expect(text).toContain("Descanso: 90s");
    expect(text).toContain("Nota: Controlar bajada");
    expect(text).not.toContain("user-secret");
  });

  it("handles empty routines", () => {
    const empty: RoutineResponseDto = {
      id: "empty",
      title: "Vacía",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      routineExercises: [],
    };
    expect(buildShareableRoutinePayload(empty).exercises).toEqual([]);
    expect(buildShareableRoutineText(empty)).toContain("(Sin ejercicios)");
  });
});
