/**
 * RootNavigator - Handles authentication-based navigation
 *
 * Auth and app use separate navigator trees. The app stack must NOT reuse the
 * screen name "VerifyEmail" — React Navigation can restore that route after
 * setAuth and leave the user stuck on verification instead of MainApp.
 */

import { createNativeStackNavigator } from "@react-navigation/native-stack";
import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  AppStateStatus,
  StyleSheet,
  View,
} from "react-native";
import KeyboardDismissButton from "../components/KeyboardDismissButton";
import { useTheme } from "../contexts/ThemeContext";
import AppleProfileCompletionGate from "../features/login/components/AppleProfileCompletionGate";
import AuthScreen from "../features/login/screens/AuthScreen";
import ForgotPasswordScreen from "../features/login/screens/ForgotPasswordScreen";
import VerifyEmailScreen from "../features/login/screens/VerifyEmailScreen";
import OnboardingScreen from "../features/onboarding/screens/OnboardingScreen";
import { prefetchProductCatalog } from "../features/nutrition/services/nutritionService";
import { prefetchExerciseCatalog } from "../services/exerciseService";
import { useApiEnvironmentStore } from "../store/useApiEnvironmentStore";
import { useAuthStore } from "../store/useAuthStore";
import { useOnboardingStore } from "../store/useOnboardingStore";
import { useSubscriptionStore } from "../store/useSubscriptionStore";

const AuthStack = createNativeStackNavigator();
const AppStack = createNativeStackNavigator();

export const RootNavigator = () => {
  const { theme } = useTheme();
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const hasSeenOnboarding = useOnboardingStore(
    (state) => state.hasSeenOnboarding
  );
  const onboardingHydrated = useOnboardingStore((state) => state.hasHydrated);
  const apiEnvironmentHydrated = useApiEnvironmentStore(
    (state) => state.hasHydrated
  );
  useSubscriptionStore((state) => state.setSubscription);
  const [isInitializing, setIsInitializing] = useState(true);
  const hasWarmedUpCatalogRef = useRef(false);
  const MainAppComponent = useRef<React.ComponentType<any> | null>(null);
  const SubscriptionStackComponent = useRef<React.ComponentType<any> | null>(
    null
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      setIsInitializing(false);
    }, 100);

    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!isAuthenticated || isInitializing) {
      hasWarmedUpCatalogRef.current = false;
      return;
    }
    if (hasWarmedUpCatalogRef.current) return;
    hasWarmedUpCatalogRef.current = true;
    void Promise.all([
      prefetchExerciseCatalog(),
      prefetchProductCatalog({ force: true, pageSize: 24 }),
    ]);
  }, [isAuthenticated, isInitializing]);

  useEffect(() => {
    if (!isAuthenticated || isInitializing) return;

    let previousState: AppStateStatus = AppState.currentState;
    const subscription = AppState.addEventListener("change", (nextState) => {
      const isReturningToForeground =
        (previousState === "background" || previousState === "inactive") &&
        nextState === "active";

      previousState = nextState;

      if (!isReturningToForeground) return;
      void Promise.all([
        prefetchExerciseCatalog(),
        prefetchProductCatalog({ force: true, pageSize: 24 }),
      ]);
    });

    return () => {
      subscription.remove();
    };
  }, [isAuthenticated, isInitializing]);

  if (isInitializing || !onboardingHydrated || !apiEnvironmentHydrated) {
    return (
      <View
        style={[
          styles.loadingContainer,
          { backgroundColor: theme.backgroundSecondary },
        ]}
      >
        <ActivityIndicator size="large" color={theme.primary} />
      </View>
    );
  }

  if (isAuthenticated && !MainAppComponent.current) {
    MainAppComponent.current = require("./BottomTabs").BottomTabs;
  }

  if (isAuthenticated && !SubscriptionStackComponent.current) {
    SubscriptionStackComponent.current =
      require("../features/subscription/screens/SubscriptionStack")
        .SubscriptionStack;
  }

  return (
    <View style={styles.root}>
      {isAuthenticated ? (
        <AppStack.Navigator
          key="app"
          initialRouteName="MainApp"
          screenOptions={{ headerShown: false }}
        >
          <AppStack.Screen
            name="MainApp"
            component={MainAppComponent.current as React.ComponentType<any>}
          />
          <AppStack.Screen
            name="SubscriptionStack"
            component={
              SubscriptionStackComponent.current as React.ComponentType<any>
            }
            options={{
              presentation: "modal",
              headerShown: false,
            }}
          />
          {/* Distinct name so auth-stack "VerifyEmail" state cannot be restored here */}
          <AppStack.Screen
            name="VerifyEmailChange"
            component={VerifyEmailScreen}
            options={{ animation: "slide_from_right" }}
          />
        </AppStack.Navigator>
      ) : (
        <AuthStack.Navigator
          key="auth"
          initialRouteName={hasSeenOnboarding ? "Auth" : "Onboarding"}
          screenOptions={{ headerShown: false }}
        >
          {!hasSeenOnboarding ? (
            <AuthStack.Screen
              name="Onboarding"
              component={OnboardingScreen}
            />
          ) : null}
          <AuthStack.Screen name="Auth" component={AuthScreen} />
          <AuthStack.Screen
            name="ForgotPassword"
            component={ForgotPasswordScreen}
            options={{ animation: "slide_from_right" }}
          />
          <AuthStack.Screen
            name="VerifyEmail"
            component={VerifyEmailScreen}
            options={{ animation: "slide_from_right" }}
          />
        </AuthStack.Navigator>
      )}
      {isAuthenticated ? <AppleProfileCompletionGate /> : null}
      <KeyboardDismissButton />
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
});
