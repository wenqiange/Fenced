import { Slot, Tabs, router, usePathname } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Platform, StyleSheet, View, Pressable, useWindowDimensions } from "react-native";
import { HIT_TARGET, radii } from "@fenced/ui";
import { AnimatedPressable, Button, Txt } from "../../src/components/ui";
import { useTranslation } from "../../src/lib/i18n";
import {
  useThemeColors,
  useThemedStyles,
  type ThemeColors,
} from "../../src/lib/theme";

/** Desktop sidebar nav. The fence tab becomes a primary CTA instead of an item. */
const NAV = [
  { href: "/", icon: "today-outline", labelKey: "tabs.today" },
  { href: "/tasks", icon: "checkbox-outline", labelKey: "tabs.tasks" },
  { href: "/calendar", icon: "calendar-outline", labelKey: "tabs.calendar" },
  { href: "/profile/circles", icon: "people-outline", labelKey: "tabs.rooms" },
  { href: "/you", icon: "person-outline", labelKey: "tabs.you" },
] as const;

function DesktopShell() {
  const t = useThemeColors();
  const { t: tr } = useTranslation("common");
  const styles = useThemedStyles(desktopStyles);
  const pathname = usePathname();

  return (
    <View style={styles.shell}>
      <View style={styles.sidebar}>
        <View style={styles.ctaWrap}>
          <Button label={tr("tabs.startFocusA11y")} icon="shield-outline" onPress={() => router.push("/session-sheet")} />
        </View>
        {NAV.map((item) => {
          const active =
            item.href === "/"
              ? pathname === "/"
              : pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <AnimatedPressable
              key={item.href}
              onPress={() => router.navigate(item.href)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={tr(item.labelKey)}
              style={[styles.navItem, active && styles.navItemActive]}
            >
              <Ionicons name={item.icon} size={20} color={active ? t.accent : t.textMuted} />
              <Txt variant="callout" weight="600" style={{ flex: 1, color: active ? t.text : t.textMuted }}>
                {tr(item.labelKey)}
              </Txt>
            </AnimatedPressable>
          );
        })}
        <View style={{ flex: 1 }} />
      </View>
      <View style={styles.main}>
        <Slot />
      </View>
    </View>
  );
}

function FenceButton({ onPress, label }: { onPress: () => void; label: string }) {
  const t = useThemeColors();
  const styles = useThemedStyles(createStyles);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={styles.fenceButton}
    >
      <View style={styles.fenceButtonInner}>
        <Ionicons name="shield" size={28} color={t.onPrimary} />
      </View>
    </Pressable>
  );
}

export default function TabLayout() {
  const t = useThemeColors();
  const { t: tr } = useTranslation("common");
  const { width } = useWindowDimensions();
  // Wide web viewports get a sidebar shell; phones and narrow windows keep tabs.
  if (Platform.OS === "web" && width >= 1024) {
    return <DesktopShell />;
  }
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: t.accent,
        tabBarInactiveTintColor: t.textMuted,
        tabBarStyle: {
          backgroundColor: t.bg,
          borderTopColor: t.borderStrong,
          height: 88,
          paddingBottom: 24,
          paddingTop: 8,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: "600",
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: tr("tabs.today"),
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="today-outline" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="tasks"
        options={{
          title: tr("tabs.tasks"),
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="checkbox-outline" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="fence"
        options={{
          title: tr("tabs.focus"),
          tabBarIcon: () => null,
          tabBarButton: () => (
            <FenceButton onPress={() => router.push("/session-sheet")} label={tr("tabs.startFocusA11y")} />
          ),
        }}
      />
      <Tabs.Screen
        name="calendar"
        options={{
          title: tr("tabs.calendar"),
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="calendar-outline" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="you"
        options={{
          title: tr("tabs.you"),
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="person-outline" size={size} color={color} />
          ),
        }}
      />
    </Tabs>
  );
}

const createStyles = (t: ThemeColors) =>
  StyleSheet.create({
    fenceButton: {
      top: -16,
      justifyContent: "center",
      alignItems: "center",
      width: 64,
      height: 64,
    },
    fenceButtonInner: {
      width: 56,
      height: 56,
      borderRadius: 28,
      backgroundColor: t.primary,
      justifyContent: "center",
      alignItems: "center",
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.2,
      shadowRadius: 8,
      elevation: 8,
    },
  });

const desktopStyles = (t: ThemeColors) =>
  StyleSheet.create({
    shell: { flex: 1, flexDirection: "row", backgroundColor: t.bg },
    sidebar: {
      width: 240,
      backgroundColor: t.surface,
      borderRightWidth: 1,
      borderRightColor: t.borderSubtle,
      paddingHorizontal: 16,
      paddingVertical: 20,
      gap: 6,
    },
    ctaWrap: { paddingBottom: 12 },
    navItem: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingHorizontal: 12,
      paddingVertical: 10,
      borderRadius: radii.md,
      minHeight: HIT_TARGET,
    },
    navItemActive: { backgroundColor: t.accentTint },
    main: { flex: 1 },
  });
