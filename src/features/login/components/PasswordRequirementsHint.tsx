import { Ionicons } from "@expo/vector-icons";
import React, { memo, useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTheme } from "../../../contexts/ThemeContext";
import {
  getPasswordRequirementStatus,
  passwordsMatch,
} from "../utils/passwordValidation";

export type PasswordRequirementsHintProps = {
  password: string;
  confirmPassword: string;
  /** Show requirement checklist (under password field). */
  showRequirements: boolean;
  /** Show match line (under confirm field). */
  showMatch: boolean;
  /**
   * On short screens: only unmet rules, or a single success line when all pass.
   */
  compact?: boolean;
};

function PasswordRequirementsHintComponent({
  password,
  confirmPassword,
  showRequirements,
  showMatch,
  compact = false,
}: PasswordRequirementsHintProps) {
  const { theme } = useTheme();
  const requirements = useMemo(
    () => getPasswordRequirementStatus(password),
    [password]
  );
  const match = passwordsMatch(password, confirmPassword);
  const confirmStarted = confirmPassword.length >= 2;
  const unmet = useMemo(
    () => requirements.filter((item) => !item.met),
    [requirements]
  );
  const allMet = unmet.length === 0;
  const visibleRequirements = compact
    ? allMet
      ? []
      : unmet
    : requirements;

  if (!showRequirements && !showMatch) {
    return null;
  }

  return (
    <View style={styles.container} accessibilityRole="summary">
      {showRequirements && (
        <View style={styles.list}>
          {compact && allMet && password.length > 0 ? (
            <View style={styles.row}>
              <Ionicons
                name="checkmark-circle"
                size={16}
                color={theme.success}
              />
              <Text style={[styles.label, { color: theme.success }]}>
                Requisitos cumplidos
              </Text>
            </View>
          ) : (
            visibleRequirements.map((item) => {
              const color = item.met ? theme.success : theme.warning;
              return (
                <View key={item.id} style={styles.row}>
                  <Ionicons
                    name={item.met ? "checkmark-circle" : "ellipse-outline"}
                    size={16}
                    color={color}
                  />
                  <Text style={[styles.label, { color }]}>{item.label}</Text>
                </View>
              );
            })
          )}
        </View>
      )}

      {showMatch && confirmStarted && (
        <View style={styles.row}>
          <Ionicons
            name={match ? "checkmark-circle" : "close-circle"}
            size={16}
            color={match ? theme.success : theme.error}
          />
          <Text
            style={[
              styles.match,
              { color: match ? theme.success : theme.error },
            ]}
          >
            {match
              ? "Las contraseñas coinciden"
              : "Las contraseñas no coinciden"}
          </Text>
        </View>
      )}
    </View>
  );
}

export const PasswordRequirementsHint = memo(PasswordRequirementsHintComponent);

const styles = StyleSheet.create({
  container: {
    gap: 6,
  },
  list: {
    gap: 4,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  label: {
    fontSize: 13,
    fontWeight: "500",
    flexShrink: 1,
  },
  match: {
    fontSize: 13,
    fontWeight: "600",
    flexShrink: 1,
  },
});
