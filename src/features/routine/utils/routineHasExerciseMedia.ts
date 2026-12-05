type RoutineMediaShape = {
  routineExercises?: Array<{
    exercise?: {
      imageUrl?: string | null;
      giftUrl?: string | null;
      gifUrl?: string | null;
    } | null;
  }> | null;
};

/**
 * True when every routine exercise has a usable static imageUrl.
 * Used to decide whether a cached/navigated routine should be refetched
 * after catalog media backfills (e.g. Cloudinary).
 */
export function routineHasExerciseMedia(
  routine: RoutineMediaShape | null | undefined
): boolean {
  const exercises = routine?.routineExercises;
  if (!Array.isArray(exercises) || exercises.length === 0) {
    return false;
  }

  return exercises.every((re) => {
    const imageUrl = re.exercise?.imageUrl;
    return typeof imageUrl === "string" && imageUrl.trim().length > 0;
  });
}
