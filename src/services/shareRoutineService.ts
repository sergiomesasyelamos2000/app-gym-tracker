import type { RoutineResponseDto } from "@sergiomesasyelamos2000/shared";
import * as FileSystem from "expo-file-system";
import { Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";

export type RoutineShareFormat = "json" | "text";

export type ShareableRoutineSet = {
  order: number;
  weight: number;
  reps: number;
  repsMin?: number;
  repsMax?: number;
  setType?: string;
  weightUnit?: "kg" | "lbs";
  repsType?: "reps" | "range";
};

export type ShareableRoutineExercise = {
  name: string;
  muscularGroup?: string;
  notes?: string[];
  restSeconds?: string;
  weightUnit?: "kg" | "lbs";
  repsType?: "reps" | "range";
  sets: ShareableRoutineSet[];
};

export type ShareableRoutinePayload = {
  version: 1;
  type: "routine";
  title: string;
  exportedAt: string;
  exercises: ShareableRoutineExercise[];
};

function sanitizeFileName(title: string): string {
  const cleaned = title
    .trim()
    .replace(/[^\w\s\-áéíóúñüÁÉÍÓÚÑÜ]/gi, "")
    .replace(/\s+/g, "-")
    .slice(0, 48);
  return cleaned || "rutina";
}

function formatSetLine(set: ShareableRoutineSet, index: number): string {
  const unit = set.weightUnit || "kg";
  const weight = `${set.weight || 0} ${unit}`;
  let repsLabel: string;
  if (set.repsType === "range" && (set.repsMin != null || set.repsMax != null)) {
    repsLabel = `${set.repsMin ?? "?"}-${set.repsMax ?? "?"} reps`;
  } else {
    repsLabel = `${set.reps || 0} reps`;
  }
  const typeLabel =
    set.setType && set.setType !== "normal" ? ` (${set.setType})` : "";
  return `  ${index + 1}. ${weight} × ${repsLabel}${typeLabel}`;
}

export function buildShareableRoutinePayload(
  routine: RoutineResponseDto,
): ShareableRoutinePayload {
  const exercises = (routine.routineExercises || [])
    .slice()
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    .map((re) => {
      const sets = (re.sets || [])
        .slice()
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
        .map((set) => ({
          order: set.order,
          weight: set.weight,
          reps: set.reps,
          ...(set.repsMin != null ? { repsMin: set.repsMin } : {}),
          ...(set.repsMax != null ? { repsMax: set.repsMax } : {}),
          ...(set.setType ? { setType: set.setType } : {}),
          ...(set.weightUnit || re.weightUnit
            ? { weightUnit: set.weightUnit || re.weightUnit }
            : {}),
          ...(set.repsType || re.repsType
            ? { repsType: set.repsType || re.repsType }
            : {}),
        }));

      const notes = (re.notes || [])
        .map((n) => n.text?.trim())
        .filter((t): t is string => Boolean(t));

      return {
        name: re.exercise?.name || "Ejercicio",
        ...(re.exercise?.muscularGroup
          ? { muscularGroup: re.exercise.muscularGroup }
          : {}),
        ...(notes.length ? { notes } : {}),
        ...(re.restSeconds ? { restSeconds: re.restSeconds } : {}),
        ...(re.weightUnit ? { weightUnit: re.weightUnit } : {}),
        ...(re.repsType ? { repsType: re.repsType } : {}),
        sets,
      };
    });

  return {
    version: 1,
    type: "routine",
    title: routine.title || "Rutina",
    exportedAt: new Date().toISOString(),
    exercises,
  };
}

export function buildShareableRoutineText(routine: RoutineResponseDto): string {
  const payload = buildShareableRoutinePayload(routine);
  const lines: string[] = [payload.title, ""];

  if (!payload.exercises.length) {
    lines.push("(Sin ejercicios)");
    return lines.join("\n");
  }

  payload.exercises.forEach((exercise, index) => {
    const group = exercise.muscularGroup
      ? ` (${exercise.muscularGroup})`
      : "";
    lines.push(`${index + 1}. ${exercise.name}${group}`);
    if (exercise.restSeconds) {
      lines.push(`   Descanso: ${exercise.restSeconds}s`);
    }
    if (exercise.notes?.length) {
      exercise.notes.forEach((note) => lines.push(`   Nota: ${note}`));
    }
    if (!exercise.sets.length) {
      lines.push("   (Sin series)");
    } else {
      exercise.sets.forEach((set, setIndex) => {
        lines.push(formatSetLine(set, setIndex));
      });
    }
    lines.push("");
  });

  return lines.join("\n").trimEnd();
}

export function buildShareableRoutineJson(routine: RoutineResponseDto): string {
  return JSON.stringify(buildShareableRoutinePayload(routine), null, 2);
}

export async function shareRoutine(
  routine: RoutineResponseDto,
  format: RoutineShareFormat,
): Promise<void> {
  const stamp = new Date().toISOString().split("T")[0];
  const baseName = sanitizeFileName(routine.title || "rutina");
  const extension = format === "json" ? "json" : "txt";
  const fileName = `${baseName}-${stamp}.${extension}`;
  const fileUri = `${Paths.cache.uri}${fileName}`;
  const content =
    format === "json"
      ? buildShareableRoutineJson(routine)
      : buildShareableRoutineText(routine);

  await FileSystem.writeAsStringAsync(fileUri, content, {
    encoding: "utf8",
  });

  if (!(await Sharing.isAvailableAsync())) {
    throw new Error("Sharing is not available on this device");
  }

  await Sharing.shareAsync(fileUri, {
    mimeType: format === "json" ? "application/json" : "text/plain",
    dialogTitle: `Compartir ${routine.title || "rutina"}`,
    UTI: format === "json" ? "public.json" : "public.plain-text",
  });
}
