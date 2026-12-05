import { routineHasExerciseMedia } from "../routineHasExerciseMedia";

describe("routineHasExerciseMedia", () => {
  it("returns false for empty routines", () => {
    expect(routineHasExerciseMedia(null)).toBe(false);
    expect(routineHasExerciseMedia({ routineExercises: [] })).toBe(false);
  });

  it("returns false when any exercise lacks imageUrl", () => {
    expect(
      routineHasExerciseMedia({
        routineExercises: [
          {
            exercise: {
              imageUrl:
                "https://res.cloudinary.com/demo/image/upload/v1/exercises/static/a.jpg",
            },
          },
          { exercise: { imageUrl: "" } },
        ],
      })
    ).toBe(false);
  });

  it("returns true when all exercises have imageUrl", () => {
    expect(
      routineHasExerciseMedia({
        routineExercises: [
          {
            exercise: {
              imageUrl:
                "https://res.cloudinary.com/demo/image/upload/v1/exercises/static/a.jpg",
            },
          },
          {
            exercise: {
              imageUrl:
                "https://res.cloudinary.com/demo/image/upload/v1/exercises/static/b.jpg",
            },
          },
        ],
      })
    ).toBe(true);
  });
});
