import React from "react";
import { fireEvent, render } from "@testing-library/react-native";
import { MessageBubble } from "../MessageBubble";

// Mock ThemeContext
jest.mock("../../../../contexts/ThemeContext", () => ({
  useTheme: () => ({
    theme: {
      primary: "blue",
      onPrimary: "#fff",
      card: "#fff",
      text: "#000",
      textSecondary: "#666",
      background: "#f8f8f8",
      border: "#eee",
      selection: "rgba(108, 59, 170, 0.12)",
    },
  }),
}));

// Mock ExportButton (child component)
jest.mock("../ExportButton", () => ({
  ExportButton: () => {
    const { View } = require("react-native");
    return <View testID="mock-export-button" />;
  },
}));

describe("MessageBubble", () => {
  it("renders user message correctly", () => {
    const message = { id: 1, text: "Hello World", sender: "user" as const };
    const { getByText } = render(<MessageBubble message={message} />);
    expect(getByText("Hello World")).toBeTruthy();
  });

  it("renders bot message correctly", () => {
    const message = { id: 2, text: "Bot Response", sender: "bot" as const };
    const { getByText } = render(<MessageBubble message={message} />);
    expect(getByText("Bot Response")).toBeTruthy();
  });

  it("renders proposed diary and plan actions for bot messages", () => {
    const onAddRecognizedFood = jest.fn();
    const onAddFoodToPlan = jest.fn();
    const message = {
      id: 3,
      text: "Prueba este snack",
      sender: "bot" as const,
      proposedActions: [
        {
          type: "add_diary_entries" as const,
          foods: [
            {
              name: "Yogur griego",
              mealType: "snack" as const,
              calories: 150,
              proteins: 15,
              carbs: 8,
              fats: 4,
              servingSize: 170,
              planDays: "training" as const,
            },
          ],
        },
      ],
    };

    const { getByText } = render(
      <MessageBubble
        message={message}
        onAddRecognizedFood={onAddRecognizedFood}
        onAddFoodToPlan={onAddFoodToPlan}
      />
    );

    expect(getByText("Propuestas")).toBeTruthy();
    expect(getByText("Yogur griego")).toBeTruthy();
    expect(getByText(/Plan:/)).toBeTruthy();
    fireEvent.press(getByText("Agregar al diario"));
    expect(onAddRecognizedFood).toHaveBeenCalled();
    fireEvent.press(getByText("Añadir al plan"));
    expect(onAddFoodToPlan).toHaveBeenCalled();
  });
});
