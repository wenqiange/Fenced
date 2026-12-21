import { useCallback } from "react";
import { StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { runOnJS } from "react-native-reanimated";
import { radii } from "@fenced/ui";
import type { LocalTask } from "../../lib/local-store";
import { Txt } from "../ui";
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../lib/theme";

const CHIP_TEXT_MAX = 14;

/**
 * Task chip inside a month cell. Tap opens the task; a 12px+ drag reports the
 * drop point so the calendar can move the task's due date to that cell.
 * Gesture callbacks run on the UI thread with Reanimated's worklet plugin,
 * so every JS-thread call goes through runOnJS (same pattern as the fence
 * gate slider). The drop point is the pointer's absolute window position —
 * the same coordinate space measureInWindow reports — so the cell under the
 * finger is the cell that receives the task, wherever on the chip the drag
 * started. Gesture-only on purpose: the cell around it keeps the keyboard- and
 * screen-reader-accessible path, the chip adds the pointer-only affordance.
 */
export function MonthTaskChip({
  task,
  dragging,
  onOpen,
  onDragStart,
  onDrop,
}: {
  task: LocalTask;
  dragging: boolean;
  onOpen: () => void;
  onDragStart: (taskId: string) => void;
  onDrop: (taskId: string, x: number, y: number) => void;
}) {
  const t = useThemeColors();
  const s = useThemedStyles(chipStyles);

  const handleDragStart = useCallback(() => {
    onDragStart(task.id);
  }, [task.id, onDragStart]);

  const handleDrop = useCallback(
    (x: number, y: number) => {
      onDrop(task.id, x, y);
    },
    [task.id, onDrop],
  );

  const handleOpen = useCallback(() => {
    onOpen();
  }, [onOpen]);

  const pan = Gesture
    .Pan()
    .activeOffsetX([-12, 12])
    .activeOffsetY([-12, 12])
    // Mouse drags on web can leave the chip mid-gesture; keep tracking them.
    .shouldCancelWhenOutside(false)
    .onBegin(() => {
      runOnJS(handleDragStart)();
    })
    .onEnd((e, success) => {
      if (!success) return;
      runOnJS(handleDrop)(e.absoluteX, e.absoluteY);
    });

  const tap = Gesture.Tap().onEnd(() => {
    runOnJS(handleOpen)();
  });

  const title = task.title.length > CHIP_TEXT_MAX ? `${task.title.slice(0, CHIP_TEXT_MAX - 1)}…` : task.title;

  return (
    <GestureDetector gesture={Gesture.Exclusive(pan, tap)}>
      <View
        style={[s.chip, dragging && { opacity: 0.5 }]}
        accessible
        accessibilityLabel={task.title}
      >
        <Txt variant="micro" numberOfLines={1} style={{ color: t.onAccentSoft }}>
          {title}
        </Txt>
      </View>
    </GestureDetector>
  );
}

const chipStyles = (t: ThemeColors) =>
  StyleSheet.create({
    chip: {
      maxWidth: "92%",
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: radii.sm,
      backgroundColor: t.accentSoft,
    },
  });