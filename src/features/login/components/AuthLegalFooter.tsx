import React, { memo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTheme } from "../../../contexts/ThemeContext";
import {
  PRIVACY_POLICY_URL,
  TERMS_OF_USE_URL,
} from "../../common/constants/legalUrls";
import { openExternalUrl } from "../../common/utils/openExternalUrl";

function AuthLegalFooterComponent() {
  const { theme } = useTheme();

  return (
    <View style={styles.container}>
      <Text style={[styles.copy, { color: theme.textTertiary }]}>
        Al continuar aceptas los{" "}
        <Text
          style={[styles.link, { color: theme.primary }]}
          onPress={() =>
            openExternalUrl(TERMS_OF_USE_URL, "No se pudo abrir los términos")
          }
        >
          Términos de uso
        </Text>{" "}
        y la{" "}
        <Text
          style={[styles.link, { color: theme.primary }]}
          onPress={() =>
            openExternalUrl(
              PRIVACY_POLICY_URL,
              "No se pudo abrir la política"
            )
          }
        >
          Política de privacidad
        </Text>
        .
      </Text>
    </View>
  );
}

export const AuthLegalFooter = memo(AuthLegalFooterComponent);

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 4,
  },
  copy: {
    fontSize: 12,
    lineHeight: 18,
    textAlign: "center",
    fontWeight: "500",
  },
  link: {
    fontWeight: "700",
  },
});
