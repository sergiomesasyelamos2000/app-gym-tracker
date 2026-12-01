import React, { useState } from "react";
import { Image, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import Markdown from "react-native-markdown-display";
import type {
  ChatDiaryFoodItem,
  MealType,
  RecognizeFoodResponseDto,
} from "@sergiomesasyelamos2000/shared";
import { useTheme } from "../../../contexts/ThemeContext";
import type { Message } from "../../../store/useChatStore";
import { isExportableContent } from "../../../utils/exportUtils";
import { withOpacity } from "../../../utils/themeStyles";
import { HEALTH_DISCLAIMER } from "../../common/constants/healthDisclaimer";
import { HealthSourcesModal } from "../../common/components/HealthSourcesModal";
import { describePlanDaysTarget } from "../utils/appendFoodToNutritionPlan";
import { ExportButton } from "./ExportButton";

type Props = {
  message: Message;
  onImagePress?: (uri: string) => void;
  onAddRecognizedFood?: (
    food: RecognizeFoodResponseDto,
    mealType?: MealType
  ) => void;
  onAddFoodToPlan?: (food: ChatDiaryFoodItem) => void;
};

const toRecognizedFood = (
  food: ChatDiaryFoodItem
): RecognizeFoodResponseDto => ({
  name: food.name,
  calories: food.calories ?? null,
  proteins: food.proteins ?? null,
  carbs: food.carbs ?? null,
  fats: food.fats ?? null,
  servingSize: food.servingSize ?? food.quantity ?? null,
});

const MessageBubbleComponent: React.FC<Props> = ({
  message,
  onImagePress,
  onAddRecognizedFood,
  onAddFoodToPlan,
}) => {
  const { theme } = useTheme();
  const [healthSourcesVisible, setHealthSourcesVisible] = useState(false);
  const isUser = message.sender === "user";
  const isBot = message.sender === "bot";
  const isFoodAnalysis = message.type === "food-analysis";

  const renderContent = () => {
    if (message.imageUri) {
      return (
        <TouchableOpacity onPress={() => onImagePress?.(message.imageUri!)}>
          <Text
            style={[
              styles.messageText,
              { color: isUser ? theme.onPrimary : theme.text },
            ]}
          >
            {message.text}
          </Text>
          <Image
            source={{ uri: message.imageUri }}
            style={styles.imagePreview}
          />
        </TouchableOpacity>
      );
    }

    if (isBot) {
      if (isFoodAnalysis) {
        const items = message.foodAnalysisItems || [];
        return (
          <View style={styles.foodAnalysisWrapper}>
            <Text style={[styles.messageText, { color: theme.text }]}>
              {message.text}
            </Text>
            {items.map((item, index) => (
              <View
                key={`${item.name}-${index}`}
                style={[
                  styles.foodCard,
                  {
                    backgroundColor: theme.background,
                    borderColor: theme.border,
                  },
                ]}
              >
                <Text style={[styles.foodName, { color: theme.text }]}>
                  {item.name}
                </Text>
                <Text style={[styles.foodMeta, { color: theme.textSecondary }]}>
                  {Math.round(item.calories || 0)} kcal · P{" "}
                  {Math.round(item.proteins || 0)}g · C{" "}
                  {Math.round(item.carbs || 0)}g · G{" "}
                  {Math.round(item.fats || 0)}g
                </Text>
                <Text style={[styles.foodMeta, { color: theme.textSecondary }]}>
                  Porción estimada: {Math.round(item.servingSize || 0)} g
                </Text>
                <TouchableOpacity
                  style={[styles.addButton, { backgroundColor: theme.primary }]}
                  onPress={() => onAddRecognizedFood?.(item)}
                >
                  <Text style={[styles.addButtonText, { color: theme.onPrimary }]}>
                    Agregar al diario
                  </Text>
                </TouchableOpacity>
              </View>
            ))}
            <View style={styles.aiEstimateRow}>
              <Text style={[styles.aiEstimateText, { color: theme.textSecondary }]}>
                {HEALTH_DISCLAIMER.aiEstimate}{" "}
              </Text>
              <Text
                style={[styles.aiEstimateLink, { color: theme.primary }]}
                onPress={() => setHealthSourcesVisible(true)}
              >
                Fuentes
              </Text>
            </View>
          </View>
        );
      }

      const proposedFoods =
        message.proposedActions?.flatMap((action) =>
          action.type === "add_diary_entries" ? action.foods : []
        ) || [];

      return (
        <View>
        <Markdown
          style={{
            body: {
              color: theme.text,
              fontSize: 15,
              lineHeight: 22,
            },
            code_block: {
              backgroundColor: theme.inputBackground,
              color: theme.text,
              padding: 12,
              borderRadius: 8,
              marginVertical: 8,
            },
            fence: {
              backgroundColor: theme.inputBackground,
              color: theme.text,
              padding: 12,
              borderRadius: 8,
              marginVertical: 8,
            },
            table: {
              borderWidth: 1,
              borderColor: theme.border,
              borderRadius: 8,
              backgroundColor: theme.card,
              overflow: "hidden",
            },
            thead: {
              backgroundColor: withOpacity(theme.primary, 0.15),
            },
            tbody: {
              backgroundColor: theme.card,
            },
            tr: {
              flexDirection: "row",
              borderBottomWidth: 1,
              borderBottomColor: theme.border,
            },
            th: {
              flex: 1,
              minWidth: 100,
              padding: 12,
              fontWeight: "bold",
              fontSize: 13,
              color: theme.text,
              textAlign: "center",
              borderRightWidth: 1,
              borderRightColor: theme.border,
              justifyContent: "center",
              alignItems: "center",
            },
            td: {
              flex: 1,
              minWidth: 100,
              padding: 10,
              fontSize: 12,
              color: theme.text,
              textAlign: "center",
              borderRightWidth: 1,
              borderRightColor: theme.border,
              justifyContent: "center",
              alignItems: "center",
            },
            link: {
              color: theme.primary,
              textDecorationLine: "underline",
            },
            list_item: {
              marginVertical: 4,
            },
          }}
          rules={{
            table: (node, children, parent, styles) => (
              <View
                key={node.key}
                style={{
                  marginVertical: 8,
                  borderWidth: 1,
                  borderColor: theme.border,
                  borderRadius: 8,
                  overflow: "hidden",
                  backgroundColor: theme.card,
                }}
              >
                {children}
              </View>
            ),
            tr: (node, children, parent, styles) => (
              <View
                key={node.key}
                style={[
                  styles.tableRow,
                  {
                    borderBottomWidth: 1,
                    borderBottomColor: theme.border,
                  },
                ]}
              >
                {children}
              </View>
            ),
            th: (node, children, parent, styles) => (
              <View
                key={node.key}
                style={[
                  styles.tableCell,
                  styles.tableHeader,
                  {
                    backgroundColor: withOpacity(theme.primary, 0.15),
                    borderRightWidth: 1,
                    borderRightColor: theme.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.tableCellText,
                    styles.tableHeaderText,
                    { color: theme.text },
                  ]}
                >
                  {children}
                </Text>
              </View>
            ),
            td: (node, children, parent, styles) => (
              <View
                key={node.key}
                style={[
                  styles.tableCell,
                  {
                    borderRightWidth: 1,
                    borderRightColor: theme.border,
                    backgroundColor: theme.card,
                  },
                ]}
              >
                <Text style={[styles.tableCellText, { color: theme.text }]}>
                  {children}
                </Text>
              </View>
            ),
          }}
        >
          {message.text}
        </Markdown>
        {proposedFoods.length > 0 ? (
          <View style={styles.foodAnalysisWrapper}>
            <Text style={[styles.foodMeta, { color: theme.textSecondary }]}>
              Propuestas
            </Text>
            {proposedFoods.map((food, index) => (
              <View
                key={`${food.name}-${index}`}
                style={[
                  styles.foodCard,
                  {
                    backgroundColor: theme.background,
                    borderColor: theme.border,
                  },
                ]}
              >
                <Text style={[styles.foodName, { color: theme.text }]}>
                  {food.name}
                </Text>
                <Text style={[styles.foodMeta, { color: theme.textSecondary }]}>
                  {Math.round(food.calories || 0)} kcal · P{" "}
                  {Math.round(food.proteins || 0)}g · C{" "}
                  {Math.round(food.carbs || 0)}g · G{" "}
                  {Math.round(food.fats || 0)}g
                </Text>
                {food.mealType ? (
                  <Text style={[styles.foodMeta, { color: theme.textSecondary }]}>
                    Comida: {food.mealType}
                  </Text>
                ) : null}
                <Text style={[styles.foodMeta, { color: theme.textSecondary }]}>
                  Plan: {describePlanDaysTarget(food.planDays)}
                </Text>
                <View style={styles.actionRow}>
                  <TouchableOpacity
                    style={[
                      styles.addButton,
                      styles.actionButton,
                      { backgroundColor: theme.primary },
                    ]}
                    onPress={() =>
                      onAddRecognizedFood?.(
                        toRecognizedFood(food),
                        food.mealType
                      )
                    }
                  >
                    <Text
                      style={[
                        styles.addButtonText,
                        { color: theme.onPrimary },
                      ]}
                    >
                      Agregar al diario
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[
                      styles.addButton,
                      styles.actionButton,
                      styles.secondaryButton,
                      { borderColor: theme.primary },
                    ]}
                    onPress={() => onAddFoodToPlan?.(food)}
                  >
                    <Text
                      style={[styles.addButtonText, { color: theme.primary }]}
                    >
                      Añadir al plan
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            ))}
          </View>
        ) : null}
        </View>
      );
    }

    return (
      <Text style={[styles.messageText, { color: theme.onPrimary }]}>
        {message.text}
      </Text>
    );
  };

  return (
    <>
      <View
        style={[
          styles.messageBubble,
          isUser
            ? {
                backgroundColor: theme.primary,
                alignSelf: "flex-end",
                borderBottomRightRadius: 6,
              }
            : {
                backgroundColor: withOpacity(theme.primary, 6),
                alignSelf: "flex-start",
                borderColor: withOpacity(theme.primary, 16),
                borderWidth: 1,
                borderLeftWidth: 3,
                borderLeftColor: theme.primary,
                borderTopLeftRadius: 6,
              },
        ]}
      >
        {renderContent()}

        {isBot && !isFoodAnalysis && isExportableContent(message.text) && (
          <ExportButton content={message.text} title="Plan de Nutrición" />
        )}
      </View>

      <HealthSourcesModal
        visible={healthSourcesVisible}
        onClose={() => setHealthSourcesVisible(false)}
      />
    </>
  );
};

const styles = StyleSheet.create({
  messageBubble: {
    padding: 14,
    borderRadius: 16,
    marginBottom: 10,
    maxWidth: "82%",
  },
  messageText: {
    fontSize: 16,
  },
  imagePreview: {
    width: 200,
    height: 200,
    borderRadius: 12,
    marginTop: 8,
  },
  table: {
    minWidth: 300,
  },
  tableRow: {
    flexDirection: "row",
    minHeight: 40,
  },
  tableCell: {
    minWidth: 100,
    paddingVertical: 10,
    paddingHorizontal: 12,
    justifyContent: "center",
    alignItems: "center",
  },
  tableHeader: {
    paddingVertical: 12,
  },
  tableCellText: {
    fontSize: 12,
    textAlign: "center",
  },
  tableHeaderText: {
    fontSize: 13,
    fontWeight: "bold",
  },
  scrollHint: {
    fontSize: 11,
    textAlign: "center",
    marginTop: 4,
    fontStyle: "italic",
  },
  foodAnalysisWrapper: {
    gap: 10,
  },
  foodCard: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    gap: 4,
  },
  foodName: {
    fontSize: 15,
    fontWeight: "700",
  },
  foodMeta: {
    fontSize: 12,
  },
  addButton: {
    marginTop: 6,
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 10,
    alignItems: "center",
  },
  actionRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 4,
  },
  actionButton: {
    flexGrow: 1,
    marginTop: 0,
  },
  secondaryButton: {
    backgroundColor: "transparent",
    borderWidth: 1,
  },
  addButtonText: {
    fontWeight: "700",
    fontSize: 12,
  },
  aiEstimateRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    marginTop: 2,
  },
  aiEstimateText: {
    fontSize: 11,
    lineHeight: 16,
  },
  aiEstimateLink: {
    fontSize: 11,
    fontWeight: "700",
    lineHeight: 16,
  },
});

// Memoized version to prevent unnecessary re-renders
export const MessageBubble = React.memo(MessageBubbleComponent);
export const MessageBubbleMemo = MessageBubble;
