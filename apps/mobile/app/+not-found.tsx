import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { EmptyState } from "../src/components/ui";
import { useTranslation } from "../src/lib/i18n";
import { useThemeColors } from "../src/lib/theme";

export default function NotFoundScreen() {
  const t = useThemeColors();
  const { t: tr } = useTranslation("common");
  return (
    <SafeAreaView style={{ flex: 1, justifyContent: "center", padding: 24, backgroundColor: t.bg }}>
      <EmptyState
        variant="open-gate"
        title={tr("notFound.title")}
        body={tr("notFound.body")}
        ctaLabel={tr("notFound.cta")}
        ctaIcon="today-outline"
        onCtaPress={() => router.replace("/")}
      />
    </SafeAreaView>
  );
}
