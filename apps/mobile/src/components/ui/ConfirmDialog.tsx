import { View } from "react-native";
import { useTranslation } from "../../lib/i18n";
import { BottomSheetModal, Button } from "./primitives";
import { Txt } from "./Txt";

/**
 * Destructive confirmations as an in-layer bottom sheet. Alert.alert is a
 * no-op on web, so every confirm that must work everywhere uses this instead.
 * Render it inside the screen (or modal) that triggers it: nested sheets
 * stack above their own layer on both platforms.
 */
export function ConfirmDialog({
  visible,
  onClose,
  title,
  message,
  confirmLabel,
  onConfirm,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  message: string;
  confirmLabel: string;
  onConfirm: () => void;
}) {
  const { t: tr } = useTranslation("common");
  return (
    <BottomSheetModal visible={visible} onClose={onClose} title={title}>
      <Txt variant="callout" tone="muted" style={{ paddingHorizontal: 20, paddingBottom: 14 }}>
        {message}
      </Txt>
      <View style={{ flexDirection: "row", gap: 12, paddingHorizontal: 20, paddingBottom: 24 }}>
        <Button label={tr("cancel")} kind="secondary" onPress={onClose} style={{ flex: 1 }} />
        <Button label={confirmLabel} kind="destructive" onPress={onConfirm} style={{ flex: 1 }} />
      </View>
    </BottomSheetModal>
  );
}