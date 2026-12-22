import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AccessibilityInfo, Platform, Pressable, StyleSheet, View } from "react-native";
import Animated, { FadeInDown, FadeOut, useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { radii } from "@fenced/ui";
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../lib/theme";
import { Txt } from "./Txt";

/**
 * Toasts: the app's transient feedback channel. Alert.alert does not render
 * on web at all, so every confirmation that must work everywhere lives in
 * ConfirmDialog instead, and toasts carry the "it worked" replies. Screen
 * level only — modal screens render their own feedback inside their layer.
 */

type ToastTone = "default" | "success" | "error";

interface ToastAction {
  label: string;
  onPress: () => void;
}

interface ToastItem {
  id: number;
  text: string;
  tone: ToastTone;
  action?: ToastAction;
}

interface ToastApi {
  show: (text: string, tone?: ToastTone, action?: ToastAction) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

/** Transient feedback for the current screen. Throws outside the host on purpose. */
export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast used outside ToastHost");
  return ctx;
}

const TOAST_MS = 3500;
/** Longer when there is something to press (Undo). */
const ACTION_TOAST_MS = 7000;
const MAX_VISIBLE = 2;

export function ToastHost({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(0);

  const dismiss = useCallback(
    (id: number) => setItems((current) => current.filter((item) => item.id !== id)),
    [],
  );

  const show = useCallback((text: string, tone: ToastTone = "default", action?: ToastAction) => {
    const id = ++nextId.current;
    setItems((current) => [...current.slice(-(MAX_VISIBLE - 1)), { id, text, tone, action }]);
    setTimeout(() => dismiss(id), action ? ACTION_TOAST_MS : TOAST_MS);
    // aria-live covers web and Android; iOS needs an explicit announcement.
    if (Platform.OS === "ios") void AccessibilityInfo.announceForAccessibility(text);
  }, [dismiss]);

  const api = useMemo(() => ({ show }), [show]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <ToastOverlay items={items} onDismiss={dismiss} />
    </ToastContext.Provider>
  );
}

function ToastOverlay({ items, onDismiss }: { items: ToastItem[]; onDismiss: (id: number) => void }) {
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const s = useThemedStyles(toastStyles);
  // The overlay stays mounted so the last toast's FadeOut can play out.
  return (
    <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { justifyContent: "flex-end" }]}>
      {/* The live region lives on the always-mounted column: TalkBack reliably
          announces content changes inside an existing region, but toasts that
          merely appear are easy to miss. */}
      <View style={[s.column, { bottom: insets.bottom + 96 }]} accessibilityLiveRegion="polite">
        {items.map((item) => (
          <Animated.View
            key={item.id}
            entering={reduce ? undefined : FadeInDown.duration(220)}
            exiting={reduce ? undefined : FadeOut.duration(180)}
            style={s.toast}
          >
            <ToastIcon item={item} />
            <ToastText item={item} />
            {item.action && (
              <Pressable
                onPress={() => {
                  item.action?.onPress();
                  onDismiss(item.id);
                }}
                accessibilityRole="button"
                hitSlop={12}
              >
                <Txt variant="callout" tone="accent" weight="700">
                  {item.action.label}
                </Txt>
              </Pressable>
            )}
          </Animated.View>
        ))}
      </View>
    </View>
  );
}

function ToastIcon({ item }: { item: ToastItem }) {
  const t = useThemeColors();
  if (item.tone === "default") return null;
  return (
    <Ionicons
      name={item.tone === "success" ? "checkmark-circle" : "alert-circle"}
      size={18}
      color={item.tone === "success" ? t.success : t.error}
    />
  );
}

function ToastText({ item }: { item: ToastItem }) {
  const t = useThemeColors();
  return (
    <Txt variant="caption" style={{ flex: 1, color: item.tone === "error" ? t.error : t.text }}>
      {item.text}
    </Txt>
  );
}

const toastStyles = (t: ThemeColors) =>
  StyleSheet.create({
    column: {
      width: "100%",
      maxWidth: 480,
      alignSelf: "center",
      gap: 8,
      paddingHorizontal: 16,
    },
    toast: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      backgroundColor: t.surfaceRaised,
      borderRadius: radii.card,
      borderWidth: StyleSheet.hairlineWidth * 2,
      borderColor: t.cardBorder,
      paddingHorizontal: 14,
      paddingVertical: 12,
      ...(t.scheme === "light"
        ? {
            shadowColor: t.shadow,
            shadowOpacity: 0.1,
            shadowRadius: 10,
            shadowOffset: { width: 0, height: 3 },
            elevation: 4,
          }
        : null),
    },
  });