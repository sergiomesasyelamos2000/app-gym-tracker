import { useNavigation, useRoute } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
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
  useWindowDimensions,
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
import { PasswordRequirementsHint } from "../components/PasswordRequirementsHint";
import {
  isPasswordFormReady,
  isStrongPassword,
} from "../utils/passwordValidation";
import {
  forgotPassword,
  resetPassword,
  verifyPasswordReset,
} from "../services/authService";

type ForgotStep = "request" | "verify" | "reset";

type RouteParams = {
  email?: string;
};

export default function ForgotPasswordScreen() {
  const navigation = useNavigation();
  const route = useRoute();
  const { theme, isDark } = useTheme();
  useFocusedStatusBar(themeBarStyle(isDark));

  const prefilledEmail = (route.params as RouteParams | undefined)?.email || "";

  const [step, setStep] = useState<ForgotStep>("request");
  const [email, setEmail] = useState(prefilledEmail);
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPasswordRequirements, setShowPasswordRequirements] =
    useState(false);
  const [showPasswordMatch, setShowPasswordMatch] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [emailFocused, setEmailFocused] = useState(false);
  const [newPasswordFocused, setNewPasswordFocused] = useState(false);
  const [confirmPasswordFocused, setConfirmPasswordFocused] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const { height: windowHeight } = useWindowDimensions();
  const isCompactHeight = windowHeight < 700;
  const [resendSecondsLeft, setResendSecondsLeft] = useState(0);
  const [activeOtpIndex, setActiveOtpIndex] = useState(0);
  const [otpErrorActive, setOtpErrorActive] = useState(false);

  const emailInputRef = useRef<TextInput>(null);
  const codeInputRef = useRef<TextInput>(null);
  const otpShake = useRef(new Animated.Value(0)).current;
  const activePulse = useRef(new Animated.Value(1)).current;
  const otpErrorTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (step === "request") {
        emailInputRef.current?.focus();
      } else if (step === "verify") {
        codeInputRef.current?.focus();
        setActiveOtpIndex(Math.min(code.length, 5));
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [step]);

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
      if (otpErrorTimerRef.current) {
        clearTimeout(otpErrorTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (step !== "verify") return;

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
      ]),
    );

    pulse.start();
    return () => pulse.stop();
  }, [step, activePulse]);

  const isValidEmail = (value: string) =>
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());

  const isResetPasswordReady = isPasswordFormReady(
    newPassword,
    confirmPassword
  );
  const isResetDisabled = isLoading || !isResetPasswordReady;

  const canResend = resendSecondsLeft === 0 && !isLoading;
  const otpDigits = useMemo(
    () =>
      Array.from({ length: 6 }, (_, index) => ({
        index,
        value: code[index] ?? "",
      })),
    [code],
  );

  const stepTitle = useMemo(() => {
    if (step === "request") return "Recuperar contraseña";
    if (step === "verify") return "Introduce el código";
    return "Nueva contraseña";
  }, [step]);

  const stepSubtitle = useMemo(() => {
    if (step === "request") {
      return "Te enviaremos un código por email para restablecer tu contraseña.";
    }
    if (step === "verify") {
      return `Introduce el código enviado a ${email.trim().toLowerCase()}`;
    }
    return "Código verificado. Elige una contraseña nueva.";
  }, [step, email]);

  const handleRequestCode = async () => {
    const normalizedEmail = email.trim().toLowerCase();
    if (!isValidEmail(normalizedEmail)) {
      Alert.alert("Email inválido", "Introduce un correo electrónico válido.");
      return;
    }

    setIsLoading(true);
    try {
      const response = await forgotPassword({ email: normalizedEmail });
      setStep("verify");
      setCode("");
      setResendSecondsLeft(60);
      Alert.alert(
        "Revisa tu correo",
        response.message || "Te hemos enviado un código de recuperación."
      );
    } catch (error: CaughtError) {
      Alert.alert("Error", getErrorMessage(error));
    } finally {
      setIsLoading(false);
    }
  };

  const handleVerifyCode = async (overrideCode?: string) => {
    const normalizedEmail = email.trim().toLowerCase();
    const otp = (overrideCode ?? code).trim();

    if (!isValidEmail(normalizedEmail)) {
      Alert.alert("Email inválido", "Introduce un correo electrónico válido.");
      return;
    }

    if (!/^\d{6}$/.test(otp)) {
      triggerOtpShake();
      Alert.alert("Código inválido", "Introduce un código de 6 dígitos.");
      return;
    }

    setIsLoading(true);
    try {
      await verifyPasswordReset({
        email: normalizedEmail,
        code: otp,
      });
      setCode(otp);
      setStep("reset");
      setNewPassword("");
      setConfirmPassword("");
      setShowPasswordRequirements(false);
      setShowPasswordMatch(false);
    } catch (error: CaughtError) {
      triggerOtpShake();
      const message = getErrorMessage(error);
      Alert.alert(
        "Código inválido",
        message === "No se pudo completar la operación. Inténtalo de nuevo."
          ? "No pudimos verificar el código. Revisa la conexión e inténtalo de nuevo."
          : message,
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleResetPassword = async () => {
    const normalizedEmail = email.trim().toLowerCase();

    if (!isValidEmail(normalizedEmail)) {
      Alert.alert("Email inválido", "Introduce un correo electrónico válido.");
      return;
    }

    if (!/^\d{6}$/.test(code.trim())) {
      setStep("verify");
      triggerOtpShake();
      Alert.alert("Código inválido", "Vuelve a introducir el código de 6 dígitos.");
      return;
    }

    if (!isStrongPassword(newPassword)) {
      Alert.alert(
        "Contraseña insegura",
        "Debe tener 8-72 caracteres, mayúscula, minúscula, número y símbolo."
      );
      return;
    }

    if (newPassword !== confirmPassword) {
      Alert.alert("Error", "Las contraseñas no coinciden.");
      return;
    }

    setIsLoading(true);
    try {
      await resetPassword({
        email: normalizedEmail,
        code: code.trim(),
        newPassword,
      });

      Alert.alert("Contraseña actualizada", "Ya puedes iniciar sesión.", [
        { text: "OK", onPress: () => navigation.goBack() },
      ]);
    } catch (error: CaughtError) {
      triggerOtpShake();
      setStep("verify");
      Alert.alert("Error", getErrorMessage(error));
    } finally {
      setIsLoading(false);
    }
  };

  const handleResendCode = async () => {
    if (!canResend) return;
    setStep("verify");
    setNewPassword("");
    setConfirmPassword("");
    await handleRequestCode();
  };

  const handleOtpPress = (index: number) => {
    setActiveOtpIndex(index);
    codeInputRef.current?.focus();
  };

  const handleOtpChange = (value: string) => {
    const sanitized = value.replace(/[^0-9]/g, "").slice(0, 6);
    setCode(sanitized);
    setActiveOtpIndex(Math.min(sanitized.length, 5));
    if (sanitized.length === 6 && !isLoading) {
      void handleVerifyCode(sanitized);
    }
  };

  const triggerOtpShake = () => {
    setOtpErrorActive(true);
    if (otpErrorTimerRef.current) {
      clearTimeout(otpErrorTimerRef.current);
    }
    otpErrorTimerRef.current = setTimeout(() => {
      setOtpErrorActive(false);
    }, 1200);

    Animated.sequence([
      Animated.timing(otpShake, {
        toValue: 8,
        duration: 45,
        useNativeDriver: true,
      }),
      Animated.timing(otpShake, {
        toValue: -8,
        duration: 45,
        useNativeDriver: true,
      }),
      Animated.timing(otpShake, {
        toValue: 6,
        duration: 45,
        useNativeDriver: true,
      }),
      Animated.timing(otpShake, {
        toValue: -6,
        duration: 45,
        useNativeDriver: true,
      }),
      Animated.timing(otpShake, {
        toValue: 0,
        duration: 45,
        useNativeDriver: true,
      }),
    ]).start();
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <ScreenHeader
        title="Recuperar contraseña"
        onBack={() => navigation.goBack()}
        leadingDisabled={isLoading}
      />
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View
            style={[
              styles.card,
              {
                backgroundColor: theme.card,
                borderColor: theme.border,
              },
            ]}
          >
            <Text style={[styles.title, { color: theme.text }]}>{stepTitle}</Text>
            <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
              {stepSubtitle}
            </Text>

            <View style={styles.steps}>
              <View
                style={[
                  styles.stepDot,
                  { backgroundColor: theme.primary },
                ]}
              />
              <View
                style={[
                  styles.stepLine,
                  {
                    backgroundColor:
                      step === "verify" || step === "reset"
                        ? theme.primary
                        : theme.border,
                  },
                ]}
              />
              <View
                style={[
                  styles.stepDot,
                  {
                    backgroundColor:
                      step === "verify" || step === "reset"
                        ? theme.primary
                        : `${theme.primary}44`,
                  },
                ]}
              />
              <View
                style={[
                  styles.stepLine,
                  {
                    backgroundColor:
                      step === "reset" ? theme.primary : theme.border,
                  },
                ]}
              />
              <View
                style={[
                  styles.stepDot,
                  {
                    backgroundColor:
                      step === "reset" ? theme.primary : `${theme.primary}44`,
                  },
                ]}
              />
            </View>

            <TextInput
              ref={emailInputRef}
              style={[
                styles.input,
                {
                  backgroundColor: theme.inputBackground,
                  borderColor: emailFocused ? theme.primary : theme.inputBorder,
                  color: theme.text,
                },
              ]}
              placeholder="Correo electrónico"
              placeholderTextColor={theme.textTertiary}
              keyboardType="email-address"
              autoCapitalize="none"
              value={email}
              onChangeText={setEmail}
              editable={!isLoading && step === "request"}
              onFocus={() => setEmailFocused(true)}
              onBlur={() => setEmailFocused(false)}
            />

            {step === "request" ? (
              <TouchableOpacity
                style={[styles.primaryButton, { backgroundColor: theme.primary }]}
                onPress={handleRequestCode}
                disabled={isLoading}
              >
                {isLoading ? (
                  <ActivityIndicator color={theme.onPrimary} />
                ) : (
                  <Text
                    style={[
                      styles.primaryButtonText,
                      { color: theme.onPrimary },
                    ]}
                  >
                    Enviar código
                  </Text>
                )}
              </TouchableOpacity>
            ) : null}

            {step === "verify" ? (
              <>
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
                            onPress={() => handleOtpPress(digit.index)}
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
                  onPress={() => void handleVerifyCode()}
                  disabled={isLoading || code.length !== 6}
                >
                  {isLoading ? (
                    <ActivityIndicator color={theme.onPrimary} />
                  ) : (
                    <Text
                      style={[
                        styles.primaryButtonText,
                        { color: theme.onPrimary },
                      ]}
                    >
                      Verificar código
                    </Text>
                  )}
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.linkButton}
                  onPress={handleResendCode}
                  disabled={!canResend}
                >
                  <Text
                    style={[
                      styles.linkText,
                      { color: canResend ? theme.primary : theme.textTertiary },
                    ]}
                  >
                    {canResend
                      ? "Reenviar código"
                      : `Reenviar código en ${resendSecondsLeft}s`}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.linkButton}
                  onPress={() => {
                    setStep("request");
                    setCode("");
                  }}
                  disabled={isLoading}
                >
                  <Text
                    style={[styles.linkText, { color: theme.textSecondary }]}
                  >
                    Cambiar email
                  </Text>
                </TouchableOpacity>
              </>
            ) : null}

            {step === "reset" ? (
              <>
                <View style={styles.passwordGroup}>
                  <View
                    style={[
                      styles.passwordInputContainer,
                      {
                        backgroundColor: theme.inputBackground,
                        borderColor: newPasswordFocused
                          ? theme.primary
                          : theme.inputBorder,
                      },
                    ]}
                  >
                    <TextInput
                      style={[
                        styles.input,
                        styles.passwordInput,
                        { color: theme.text },
                      ]}
                      placeholder="Nueva contraseña"
                      placeholderTextColor={theme.textTertiary}
                      secureTextEntry={!showNewPassword}
                      value={newPassword}
                      onChangeText={setNewPassword}
                      editable={!isLoading}
                      onFocus={() => {
                        setNewPasswordFocused(true);
                        setShowPasswordRequirements(true);
                      }}
                      onBlur={() => {
                        setNewPasswordFocused(false);
                        setShowPasswordRequirements(true);
                      }}
                    />
                    <TouchableOpacity
                      style={styles.eyeButton}
                      onPress={() => setShowNewPassword((prev) => !prev)}
                      activeOpacity={0.7}
                    >
                      <Ionicons
                        name={
                          showNewPassword ? "eye-off-outline" : "eye-outline"
                        }
                        size={20}
                        color={theme.textSecondary}
                      />
                    </TouchableOpacity>
                  </View>
                  <PasswordRequirementsHint
                    password={newPassword}
                    confirmPassword={confirmPassword}
                    showRequirements={
                      showPasswordRequirements || newPassword.length > 0
                    }
                    showMatch={false}
                    compact={isCompactHeight}
                  />
                </View>

                <View style={styles.passwordGroup}>
                  <View
                    style={[
                      styles.passwordInputContainer,
                      {
                        backgroundColor: theme.inputBackground,
                        borderColor: confirmPasswordFocused
                          ? theme.primary
                          : theme.inputBorder,
                      },
                    ]}
                  >
                    <TextInput
                      style={[
                        styles.input,
                        styles.passwordInput,
                        { color: theme.text },
                      ]}
                      placeholder="Confirmar nueva contraseña"
                      placeholderTextColor={theme.textTertiary}
                      secureTextEntry={!showConfirmPassword}
                      value={confirmPassword}
                      onChangeText={setConfirmPassword}
                      editable={!isLoading}
                      onFocus={() => setConfirmPasswordFocused(true)}
                      onBlur={() => {
                        setConfirmPasswordFocused(false);
                        setShowPasswordMatch(true);
                      }}
                    />
                    <TouchableOpacity
                      style={styles.eyeButton}
                      onPress={() => setShowConfirmPassword((prev) => !prev)}
                      activeOpacity={0.7}
                    >
                      <Ionicons
                        name={
                          showConfirmPassword
                            ? "eye-off-outline"
                            : "eye-outline"
                        }
                        size={20}
                        color={theme.textSecondary}
                      />
                    </TouchableOpacity>
                  </View>
                  <PasswordRequirementsHint
                    password={newPassword}
                    confirmPassword={confirmPassword}
                    showRequirements={false}
                    showMatch={
                      showPasswordMatch || confirmPassword.length >= 2
                    }
                  />
                </View>

                <TouchableOpacity
                  style={[
                    styles.primaryButton,
                    {
                      backgroundColor: theme.primary,
                      opacity: isResetDisabled ? 0.5 : 1,
                    },
                  ]}
                  onPress={handleResetPassword}
                  disabled={isResetDisabled}
                >
                  {isLoading ? (
                    <ActivityIndicator color={theme.onPrimary} />
                  ) : (
                    <Text
                      style={[
                        styles.primaryButtonText,
                        { color: theme.onPrimary },
                      ]}
                    >
                      Actualizar contraseña
                    </Text>
                  )}
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.linkButton}
                  onPress={() => {
                    setStep("verify");
                    setNewPassword("");
                    setConfirmPassword("");
                    setShowPasswordRequirements(false);
                    setShowPasswordMatch(false);
                  }}
                  disabled={isLoading}
                >
                  <Text
                    style={[styles.linkText, { color: theme.textSecondary }]}
                  >
                    Cambiar código
                  </Text>
                </TouchableOpacity>
              </>
            ) : null}

            <TouchableOpacity
              style={styles.secondaryButton}
              onPress={() => navigation.goBack()}
              disabled={isLoading}
            >
              <Text style={[styles.secondaryText, { color: theme.textSecondary }]}>
                Volver a iniciar sesión
              </Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    justifyContent: "center",
    paddingHorizontal: 24,
    paddingVertical: 30,
  },
  card: {
    borderRadius: 20,
    padding: 20,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 4,
  },
  title: {
    fontSize: 24,
    fontWeight: "800",
    marginBottom: 6,
  },
  subtitle: {
    fontSize: 14,
    marginBottom: 18,
    lineHeight: 20,
  },
  steps: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 16,
  },
  stepDot: {
    width: 18,
    height: 18,
    borderRadius: 9,
  },
  stepLine: {
    flex: 1,
    height: 2,
    marginHorizontal: 8,
  },
  input: {
    borderRadius: 12,
    borderWidth: 2,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    marginBottom: 10,
    fontWeight: "500",
    ...Platform.select({
      web: { outlineStyle: "none" as const, outlineWidth: 0 },
    }),
  },
  passwordGroup: {
    gap: 8,
    marginBottom: 10,
  },
  passwordInputContainer: {
    borderRadius: 12,
    borderWidth: 2,
    flexDirection: "row",
    alignItems: "center",
  },
  passwordInput: {
    flex: 1,
    borderWidth: 0,
    marginBottom: 0,
    paddingRight: 8,
  },
  eyeButton: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 4,
  },
  otpWrapper: {
    marginBottom: 10,
  },
  hiddenOtpInput: {
    position: "absolute",
    opacity: 0,
    width: 1,
    height: 1,
  },
  otpRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 8,
  },
  otpBoxWrapper: {
    flex: 1,
  },
  otpBox: {
    width: "100%",
    height: 56,
    borderRadius: 12,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  otpText: {
    fontSize: 24,
    fontWeight: "700",
  },
  hint: {
    fontSize: 12,
    marginTop: -2,
    marginBottom: 12,
  },
  primaryButton: {
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 6,
  },
  primaryButtonText: {
    fontSize: 16,
    fontWeight: "700",
  },
  linkButton: {
    alignItems: "center",
    paddingVertical: 8,
    marginTop: 2,
  },
  linkText: {
    fontSize: 14,
    fontWeight: "700",
  },
  secondaryButton: {
    alignItems: "center",
    paddingVertical: 10,
    marginTop: 6,
  },
  secondaryText: {
    fontSize: 14,
    fontWeight: "600",
  },
});
