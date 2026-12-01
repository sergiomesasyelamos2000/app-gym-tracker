import { Ionicons } from "@expo/vector-icons";
import React, { useCallback, useRef, useState } from "react";
import {
  Dimensions,
  FlatList,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  ViewToken,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTheme } from "../../../contexts/ThemeContext";
import {
  themeBarStyle,
  useFocusedStatusBar,
} from "../../../hooks/useFocusedStatusBar";
import { useOnboardingStore } from "../../../store/useOnboardingStore";

type Slide = {
  id: string;
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle: string;
};

const SLIDES: Slide[] = [
  {
    id: "workout",
    icon: "barbell-outline",
    title: "Entrena a tu ritmo",
    subtitle:
      "Crea rutinas, registra series y pesos, y sigue tus entrenos con claridad.",
  },
  {
    id: "nutrition",
    icon: "nutrition-outline",
    title: "Nutrición bajo control",
    subtitle:
      "Lleva tu diario alimentario y macros para alinear dieta y objetivos.",
  },
  {
    id: "progress",
    icon: "trending-up-outline",
    title: "Mira tu progreso",
    subtitle:
      "Consulta tu actividad y evolución desde Inicio para mantener el foco.",
  },
  {
    id: "start",
    icon: "rocket-outline",
    title: "Todo listo para empezar",
    subtitle:
      "Entra con Google, Apple o email y empieza a construir tu hábito fitness.",
  },
];

const { width: SCREEN_WIDTH } = Dimensions.get("window");

export default function OnboardingScreen() {
  const { theme, isDark } = useTheme();
  useFocusedStatusBar(themeBarStyle(isDark));
  const completeOnboarding = useOnboardingStore(
    (state) => state.completeOnboarding
  );
  const [index, setIndex] = useState(0);
  const listRef = useRef<FlatList<Slide>>(null);

  const finish = useCallback(() => {
    completeOnboarding();
  }, [completeOnboarding]);

  const goNext = useCallback(() => {
    if (index >= SLIDES.length - 1) {
      finish();
      return;
    }
    const next = index + 1;
    listRef.current?.scrollToIndex({ index: next, animated: true });
    setIndex(next);
  }, [finish, index]);

  const onViewableItemsChanged = useRef(
    ({ viewableItems }: { viewableItems: ViewToken[] }) => {
      const first = viewableItems[0];
      if (first?.index != null) {
        setIndex(first.index);
      }
    }
  ).current;

  const viewabilityConfig = useRef({
    viewAreaCoveragePercentThreshold: 60,
  }).current;

  const onScrollEnd = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const next = Math.round(
        event.nativeEvent.contentOffset.x / SCREEN_WIDTH
      );
      if (next !== index && next >= 0 && next < SLIDES.length) {
        setIndex(next);
      }
    },
    [index]
  );

  const isLast = index === SLIDES.length - 1;

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      <View style={styles.decorativeBackground} pointerEvents="none">
        <View
          style={[styles.gradientBlob1, { backgroundColor: theme.primary }]}
        />
        <View
          style={[styles.gradientBlob2, { backgroundColor: theme.primary }]}
        />
      </View>

      <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
        <View style={styles.topBar}>
          <View style={styles.brandRow}>
            <View
              style={[styles.brandAccent, { backgroundColor: theme.primary }]}
            />
            <Text style={[styles.brandName, { color: theme.text }]}>
              EvoFit
            </Text>
          </View>
          {!isLast ? (
            <TouchableOpacity
              onPress={finish}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              accessibilityRole="button"
              accessibilityLabel="Saltar onboarding"
            >
              <Text style={[styles.skip, { color: theme.textSecondary }]}>
                Saltar
              </Text>
            </TouchableOpacity>
          ) : (
            <View style={styles.skipPlaceholder} />
          )}
        </View>

        <FlatList
          ref={listRef}
          data={SLIDES}
          keyExtractor={(item) => item.id}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          bounces={false}
          onMomentumScrollEnd={onScrollEnd}
          onViewableItemsChanged={onViewableItemsChanged}
          viewabilityConfig={viewabilityConfig}
          getItemLayout={(_, i) => ({
            length: SCREEN_WIDTH,
            offset: SCREEN_WIDTH * i,
            index: i,
          })}
          renderItem={({ item }) => (
            <View style={[styles.slide, { width: SCREEN_WIDTH }]}>
              <View
                style={[
                  styles.iconWrap,
                  {
                    backgroundColor: isDark
                      ? theme.surfaceElevated
                      : theme.selection,
                  },
                ]}
              >
                <Ionicons name={item.icon} size={48} color={theme.primary} />
              </View>
              <Text style={[styles.title, { color: theme.text }]}>
                {item.title}
              </Text>
              <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
                {item.subtitle}
              </Text>
            </View>
          )}
        />

        <View style={styles.footer}>
          <View style={styles.dots}>
            {SLIDES.map((slide, i) => (
              <View
                key={slide.id}
                style={[
                  styles.dot,
                  {
                    backgroundColor:
                      i === index ? theme.primary : theme.border,
                    width: i === index ? 22 : 8,
                  },
                ]}
              />
            ))}
          </View>

          <TouchableOpacity
            style={[styles.cta, { backgroundColor: theme.primary }]}
            onPress={goNext}
            activeOpacity={0.85}
            accessibilityRole="button"
          >
            <Text style={[styles.ctaText, { color: theme.onPrimary }]}>
              {isLast ? "Empezar" : "Siguiente"}
            </Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  decorativeBackground: {
    ...StyleSheet.absoluteFillObject,
    overflow: "hidden",
  },
  gradientBlob1: {
    position: "absolute",
    width: 340,
    height: 340,
    borderRadius: 170,
    opacity: 0.08,
    top: -120,
    right: -90,
  },
  gradientBlob2: {
    position: "absolute",
    width: 260,
    height: 260,
    borderRadius: 130,
    opacity: 0.06,
    bottom: 80,
    left: -80,
  },
  safe: { flex: 1 },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 24,
    paddingTop: 8,
    paddingBottom: 4,
  },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  brandAccent: { width: 4, height: 24, borderRadius: 2 },
  brandName: { fontSize: 22, fontWeight: "800", letterSpacing: -0.5 },
  skip: { fontSize: 15, fontWeight: "600" },
  skipPlaceholder: { width: 48 },
  slide: {
    flex: 1,
    paddingHorizontal: 32,
    justifyContent: "center",
    alignItems: "center",
    gap: 18,
  },
  iconWrap: {
    width: 112,
    height: 112,
    borderRadius: 32,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  title: {
    fontSize: 28,
    fontWeight: "800",
    letterSpacing: -0.6,
    textAlign: "center",
  },
  subtitle: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: "500",
    textAlign: "center",
    maxWidth: 320,
  },
  footer: {
    paddingHorizontal: 24,
    paddingBottom: Platform.OS === "ios" ? 8 : 16,
    gap: 20,
  },
  dots: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 8,
  },
  dot: {
    height: 8,
    borderRadius: 4,
  },
  cta: {
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  ctaText: {
    fontSize: 16,
    fontWeight: "700",
    letterSpacing: 0.2,
  },
});
