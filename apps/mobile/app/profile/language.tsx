import { ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { AnimatedPressable, IconButton, Txt } from "../../src/components/ui";
import { useAppSelector } from "../../src/hooks/use-app-state";
import { deviceLanguage, LANGUAGE_NAMES, useTranslation, type Language, type LanguagePreference } from "../../src/lib/i18n";
import { updateUserSettings } from "../../src/lib/local-store";
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../src/lib/theme";

const OPTIONS: LanguagePreference[] = ["auto", ...(Object.keys(LANGUAGE_NAMES) as Language[])];

export default function LanguageScreen() {
  const t = useThemeColors();
  const s = useThemedStyles(createStyles);
  const { t: tr } = useTranslation(["settings", "common"]);
  const preference = useAppSelector((st) => st.settings.language);

  return (
    <SafeAreaView style={s.container}>
      <View style={s.header}>
        <IconButton icon="chevron-back" label={tr("common:back")} onPress={() => router.back()} />
        <Txt variant="headline" accessibilityRole="header">
          {tr("language.title")}
        </Txt>
      </View>
      <ScrollView contentContainerStyle={{ padding: 20 }}>
        <View style={s.list} accessibilityRole="radiogroup" accessibilityLabel={tr("language.title")}>
          {OPTIONS.map((option, i) => {
            const label = option === "auto" ? tr("language.auto") : LANGUAGE_NAMES[option];
            const detail =
              option === "auto" ? tr("language.autoDetail", { language: LANGUAGE_NAMES[deviceLanguage()] }) : null;
            return (
              <AnimatedPressable
                key={option}
                // The store applies it to i18next straight away; nothing to reload.
                onPress={() => updateUserSettings({ language: option })}
                haptic="selection"
                accessibilityRole="radio"
                accessibilityState={{ checked: preference === option }}
                accessibilityLabel={detail ? `${label}. ${detail}` : label}
                style={[s.row, i < OPTIONS.length - 1 && s.rowBorder]}
              >
                <View style={{ flex: 1 }}>
                  <Txt variant="body" weight="600">
                    {label}
                  </Txt>
                  {detail && (
                    <Txt variant="caption" tone="muted">
                      {detail}
                    </Txt>
                  )}
                </View>
                {preference === option && <Ionicons name="checkmark-circle" size={22} color={t.accent} />}
              </AnimatedPressable>
            );
          })}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (t: ThemeColors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: t.bg },
    header: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      paddingHorizontal: 8,
      paddingVertical: 6,
      borderBottomWidth: 1,
      borderBottomColor: t.border,
    },
    list: { backgroundColor: t.surface, borderRadius: 12, overflow: "hidden" },
    row: { flexDirection: "row", alignItems: "center", minHeight: 56, paddingHorizontal: 16, paddingVertical: 10, gap: 12 },
    rowBorder: { borderBottomWidth: 1, borderBottomColor: t.border },
  });
