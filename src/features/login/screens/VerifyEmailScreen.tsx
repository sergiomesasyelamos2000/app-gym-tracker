import { useNavigation, useRoute } from "@react-navigation/native";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  Pressable,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTheme } from "../../../contexts/ThemeContext";
import {
  themeBarStyle,
  useFocusedStatusBar,
} from "../../../hooks/useFocusedStatusBar";
import { ScreenHeader } from "../../common/components/ScreenHeader";
import { CaughtError, getErrorMessage } from "../../../types";
import { prefetchProductCatalog } from "../../nutrition/services/nutritionService";
import { prefetchExerciseCatalog } from "../../../services/exerciseService";
import { useAuthStore } from "../../../store/useAuthStore";
import {
  resendEmailVerification,
  verifyEmail,
} from "../services/authService";

type RouteParams = {
  email?: string;
  purpose?: "register" | "login" | "email_change";
  /** When true, send a fresh OTP on mount (e.g. login blocked). */
  autoResend?: boolean;
};

export default function VerifyEmailScreen() {
  const navigation = useNavigation();
  const route = useRoute();
  const { theme, isDark } = useTheme();
  useFocusedStatusBar(themeBarStyle(isDark));

  const params = (route.params as RouteParams | undefined) || {};
  const [email] = useState((params.email || "").trim().toLowerCase());
  const [code, setCode] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [resendSecondsLeft, setResendSecondsLeft] = useState(
    params.autoResend ? 0 : 60
  );
  const [activeOtpIndex, setActiveOtpIndex] = useState(0);
  const [otpErrorActive, setOtpErrorActive] = useState(false);

  const setAuth = useAuthStore((state) => state.setAuth);
  const clearAuth = useAuthStore((state) => state.clearAuth);
  const updateUser = useAuthStore((state) => state.updateUser);
  const setWelcomeMessage = useAuthStore((state) => state.setWelcomeMessage);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);

  const codeInputRef = useRef<TextInput>(null);
  const otpShake = useRef(new Animated.Value(0)).current;
  const activePulse = useRef(new Animated.Value(1)).current;
  const otpErrorTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const didAutoResend = useRef(false);
  const verifyInFlight = useRef(false);
  const purpose = params.purpose ?? "register";

  useEffect(() => {
    const timer = setTimeout(() => {
      codeInputRef.current?.focus();
      setActiveOtpIndex(Math.min(code.length, 5));
    }, 250);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (resendSecondsLeft <= 0) return;
    const timer = setInterval(() => {
      setResendSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [resendSecondsLeft]);

  useEffect(() => {
    return () => {
      if (otpErrorTimerRef.current) clearTimeout(otpErrorTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(activePulse, {
          toValue: 1.05,
          duration: 450,
          useNativeDriver: true,
        }),
        Animated.timing(activePulse, {
          toValue: 1,
          duration: 450,
          useNativeDriver: true,
        }),
      ])
    );
    pulse.start();
    return () => pulse.stop();
  }, [activePulse]);

  useEffect(() => {
    if (!params.autoResend || didAutoResend.current || !email) return;
    didAutoResend.current = true;
    void (async () => {
      try {
        await resendEmailVerification({ email });
        setResendSecondsLeft(60);
      } catch {
        // Silent — user can tap resend.
      }
    })();
  }, [params.autoResend, email]);

  const canResend = resendSecondsLeft === 0 && !isLoading;
  const otpDigits = useMemo(
    () =>
      Array.from({ length: 6 }, (_, index) => ({
        index,
        value: code[index] ?? "",
      })),
    [code]
  );

  const subtitle = useMemo(() => {
    if (params.purpose === "email_change") {
      return `Introduce el código enviado a ${email} para confirmar tu nuevo email.`;
    }
    return `Introduce el código enviado a ${email}`;
  }, [email, params.purpose]);

  const triggerOtpShake = () => {
    setOtpErrorActive(true);
    if (otpErrorTimerRef.current) clearTimeout(otpErrorTimerRef.current);
    otpErrorTimerRef.current = setTimeout(() => setOtpErrorActive(false), 1200);

    Animated.sequence([
      Animated.timing(otpShake, { toValue: 8, duration: 45, useNativeDriver: true }),
      Animated.timing(otpShake, { toValue: -8, duration: 45, useNativeDriver: true }),
      Animated.timing(otpShake, { toValue: 6, duration: 45, useNativeDriver: true }),
      Animated.timing(otpShake, { toValue: -6, duration: 45, useNativeDriver: true }),
      Animated.timing(otpShake, { toValue: 0, duration: 45, useNativeDriver: true }),
    ]).start();
  };

  const handleBack = () => {
    // email_change lives on the authenticated stack
    if (purpose === "email_change") {
      if (navigation.canGoBack()) {
        navigation.goBack();
        return;
      }
      if (isAuthenticated) {
        (navigation as any).navigate("MainApp");
      }
      return;
    }

    // register / login: never enter the app via back.
    // If a session was created but UI stuck here, drop it so Auth tree remounts.
    if (isAuthenticated) {
      void clearAuth();
      return;
    }

    if (navigation.canGoBack()) {
      navigation.goBack();
    }
  };

  const handleVerify = async (overrideCode?: string) => {
    const otp = (overrideCode ?? code).trim();
    if (!email) {
      Alert.alert("Email inválido", "Vuelve a intentarlo desde el registro.");
      return;
    }
    if (!/^\d{6}$/.test(otp)) {
      triggerOtpShake();
      Alert.alert("Código inválido", "Introduce un código de 6 dígitos.");
      return;
    }
    if (verifyInFlight.current || isLoading) {
      return;
    }

    verifyInFlight.current = true;
    setIsLoading(true);
    try {
      const authResponse = await verifyEmail({ email, code: otp });
      if (!authResponse?.user || !authResponse?.tokens?.accessToken) {
        throw new Error("Respuesta de verificación incompleta");
      }

      if (purpose === "email_change" && isAuthenticated) {
        updateUser(authResponse.user);
        setAuth(authResponse.user, authResponse.tokens);
        Alert.alert("Email verificado", "Tu nuevo email está confirmado.", [
          { text: "OK", onPress: handleBack },
        ]);
        return;
      }

      // register / login: create session — RootNavigator swaps to App stack at MainApp
      setAuth(authResponse.user, authResponse.tokens);
      void Promise.all([
        prefetchExerciseCatalog({ force: true }),
        prefetchProductCatalog({ force: true, pageSize: 24 }),
      ]);
      setWelcomeMessage(`Bienvenido ${authResponse.user.name}`);
    } catch (error: CaughtError) {
      triggerOtpShake();
      Alert.alert("Código inválido", getErrorMessage(error));
    } finally {
      verifyInFlight.current = false;
      setIsLoading(false);
    }
  };

  const handleResend = async () => {
    if (!canResend || !email) return;
    setIsLoading(true);
    try {
      const response = await resendEmailVerification({ email });
      setCode("");
      setResendSecondsLeft(60);
      Alert.alert(
        "Revisa tu correo",
        response.message || "Te hemos enviado un nuevo código."
      );
    } catch (error: CaughtError) {
      Alert.alert("Error", getErrorMessage(error));
    } finally {
      setIsLoading(false);
    }
  };

  const handleOtpChange = (value: string) => {
    const sanitized = value.replace(/[^0-9]/g, "").slice(0, 6);
    setCode(sanitized);
    setActiveOtpIndex(Math.min(sanitized.length, 5));
    if (sanitized.length === 6 && !isLoading) {
      void handleVerify(sanitized);
    }
  };

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: theme.background }]}
    >
      <ScreenHeader
        title="Verificar email"
        onBack={handleBack}
        leadingDisabled={isLoading}
      />
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          <View
            style={[
              styles.card,
              { backgroundColor: theme.card, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.title, { color: theme.text }]}>
              Introduce el código
            </Text>
            <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
              {subtitle}
            </Text>

            <Animated.View
              style={[
                styles.otpWrapper,
                { transform: [{ translateX: otpShake }] },
              ]}
            >
              <TextInput
                ref={codeInputRef}
                value={code}
                onChangeText={handleOtpChange}
                keyboardType="number-pad"
                maxLength={6}
                textContentType="oneTimeCode"
                autoComplete="one-time-code"
                style={styles.hiddenOtpInput}
                editable={!isLoading}
              />

              <View style={styles.otpRow}>
                {otpDigits.map((digit) => {
                  const isFilled = !!digit.value;
                  const isActive =
                    activeOtpIndex === digit.index ||
                    (digit.index === code.length && code.length < 6);

                  return (
                    <Animated.View
                      key={`otp-${digit.index}`}
                      style={[
                        styles.otpBoxWrapper,
                        isActive && { transform: [{ scale: activePulse }] },
                      ]}
                    >
                      <Pressable
                        onPress={() => {
                          setActiveOtpIndex(digit.index);
                          codeInputRef.current?.focus();
                        }}
                        style={[
                          styles.otpBox,
                          {
                            backgroundColor: theme.card,
                            borderColor: otpErrorActive
                              ? theme.error
                              : isActive
                                ? theme.primary
                                : isFilled
                                  ? theme.primaryLight
                                  : theme.border,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.otpText,
                            {
                              color: otpErrorActive
                                ? theme.error
                                : theme.text,
                            },
                          ]}
                        >
                          {digit.value || ""}
                        </Text>
                      </Pressable>
                    </Animated.View>
                  );
                })}
              </View>
            </Animated.View>

            <TouchableOpacity
              style={[
                styles.primaryButton,
                {
                  backgroundColor: theme.primary,
                  opacity: code.length === 6 && !isLoading ? 1 : 0.5,
                },
              ]}
              onPress={() => void handleVerify()}
              disabled={isLoading || code.length !== 6}
            >
              {isLoading ? (
                <ActivityIndicator color={theme.onPrimary} />
              ) : (
                <Text
                  style={[styles.primaryButtonText, { color: theme.onPrimary }]}
                >
                  Verificar
                </Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => void handleResend()}
              disabled={!canResend}
              style={styles.resendButton}
            >
              <Text
                style={{
                  color: canResend ? theme.primary : theme.textTertiary,
                  fontWeight: "600",
                }}
              >
                {canResend
                  ? "Reenviar código"
                  : `Reenviar en ${resendSecondsLeft}s`}
              </Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 20, flexGrow: 1 },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 20,
    gap: 16,
  },
  title: { fontSize: 22, fontWeight: "800" },
  subtitle: { fontSize: 14, lineHeight: 20 },
  otpWrapper: { marginTop: 4 },
  hiddenOtpInput: {
    position: "absolute",
    opacity: 0,
    height: 1,
    width: 1,
  },
  otpRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 8,
  },
  otpBoxWrapper: { flex: 1 },
  otpBox: {
    borderWidth: 1.5,
    borderRadius: 12,
    height: 52,
    alignItems: "center",
    justifyContent: "center",
  },
  otpText: { fontSize: 22, fontWeight: "700" },
  primaryButton: {
    height: 48,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryButtonText: { fontSize: 16, fontWeight: "700" },
  resendButton: { alignItems: "center", paddingVertical: 8 },
});
