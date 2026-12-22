import { useMemo, useState } from "react";
import { ScrollView, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { FencedBlocking, SANDBOX_CATALOG, sandboxAppsFor } from "@fenced/blocking";
import { HIT_TARGET, radii } from "@fenced/ui";
import { useAppSelector } from "../../hooks/use-app-state";
import i18n, { useTranslation } from "../../lib/i18n";
import { addFence, updateFence, type LocalFence } from "../../lib/local-store";
import type { Catalog } from "../../lib/i18n/resources";
import { fenceDisplayName } from "../../lib/session-label";
import { useThemeColors } from "../../lib/theme";
import { AnimatedPressable, Badge, BottomSheetModal, Button, Chip, SectionHeader, Txt } from "../ui";
import { ShieldOverlay } from "./ShieldOverlay";

type IconName = React.ComponentProps<typeof Ionicons>["name"];
type CategoryId = keyof Catalog["session"]["fence"]["category"];

/** Human summary of what a fence keeps out. Follows the language when the caller uses `useTranslation`. */
export function describeFence(f: LocalFence | undefined): string {
  const tr = i18n.getFixedT(null, "session");
  if (!f) return tr("fence.choose");
  const cats = SANDBOX_CATALOG.filter((c) => f.categoryTokens.includes(c.id)).map((c) => tr(`fence.category.${c.id as CategoryId}`, c.label));
  const apps = f.appTokens.length;
  const name = fenceDisplayName(f.name);
  if (cats.length === 0 && apps === 0) return `${name} · ${tr("fence.nothing")}`;
  const parts = [...cats.slice(0, 2), cats.length > 2 ? `+${cats.length - 2}` : null, apps ? tr("fence.apps", { count: apps }) : null];
  return `${name} · ${parts.filter(Boolean).join(", ")}`;
}

export function FencePickerSheet({
  visible,
  selectedId,
  onSelect,
  onClose,
}: {
  visible: boolean;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onClose: () => void;
}) {
  const t = useThemeColors();
  const { t: tr } = useTranslation(["session", "common"]);
  const fences = useAppSelector((s) => s.fences);
  const fenceStyle = useAppSelector((s) => s.settings.fenceStyle);
  const sandbox = FencedBlocking.isSandbox();
  // On iOS only Apple's own picker can name an app, so our list would do nothing.
  const ownList = sandbox || FencedBlocking.getCapabilities().platform !== "ios";
  const current = fences.find((f) => f.id === selectedId) ?? fences.find((f) => f.isDefault) ?? fences[0];
  const [expanded, setExpanded] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [preview, setPreview] = useState(false);
  const previewApp = useMemo(() => (current ? sandboxAppsFor(current)[0] ?? null : null), [current]);

  const toggleCategory = (id: string) => {
    if (!current) return;
    const has = current.categoryTokens.includes(id);
    updateFence(current.id, {
      categoryTokens: has ? current.categoryTokens.filter((c) => c !== id) : [...current.categoryTokens, id],
    });
  };

  const toggleApp = (id: string) => {
    if (!current) return;
    const has = current.appTokens.includes(id);
    updateFence(current.id, { appTokens: has ? current.appTokens.filter((a) => a !== id) : [...current.appTokens, id] });
  };

  const chooseNative = async () => {
    if (!current) return;
    await FencedBlocking.requestAuthorization();
    updateFence(current.id, await FencedBlocking.presentAppPicker(current));
  };

  return (
    <BottomSheetModal visible={visible} onClose={onClose} title={tr("fence.title")}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 12 }}>
        {sandbox && (
          <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-start", backgroundColor: t.infoSoft, padding: 12, borderRadius: radii.md, marginTop: 8 }}>
            <Ionicons name="flask-outline" size={18} color={t.info} />
            <Txt variant="caption" style={{ color: t.info, flex: 1 }}>
              {tr("fence.sandboxNotice")}
            </Txt>
          </View>
        )}

        <SectionHeader title={tr("fence.listsTitle")} />
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {fences.map((f) => (
            <Chip key={f.id} label={fenceDisplayName(f.name)} selected={f.id === current?.id} onPress={() => onSelect(f.id)} icon="shield-outline" />
          ))}
        </View>
        <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
          <TextInput
            value={newName}
            onChangeText={setNewName}
            placeholder={tr("fence.newPlaceholder")}
            placeholderTextColor={t.textMuted}
            accessibilityLabel={tr("fence.newA11y")}
            style={{ flex: 1, minHeight: HIT_TARGET, borderRadius: radii.md, borderWidth: 1, borderColor: t.borderStrong, paddingHorizontal: 12, color: t.text, backgroundColor: t.surface }}
          />
          <Button
            label={tr("fence.add")}
            kind="secondary"
            disabled={!newName.trim()}
            onPress={() => {
              const f = addFence({ name: newName.trim(), categoryTokens: current?.categoryTokens ?? [] , isDefault: false });
              setNewName("");
              onSelect(f.id);
            }}
            style={{ minHeight: HIT_TARGET }}
          />
        </View>

        {current && (
          <>
            <SectionHeader title={tr("fence.blocksTitle", { name: fenceDisplayName(current.name) })} />
            {!sandbox && (
              <Button label={tr("fence.chooseNative")} kind="secondary" icon="apps-outline" onPress={() => void chooseNative()} style={{ marginBottom: 10 }} />
            )}
            {!ownList && (
              <Txt variant="caption" tone="muted">
                {current.appTokens.length ? tr("fence.selectedCount", { count: current.appTokens.length }) : tr("fence.nothing")}
              </Txt>
            )}
            {(ownList ? SANDBOX_CATALOG : []).map((cat) => {
              const on = current.categoryTokens.includes(cat.id);
              const appsOn = cat.apps.filter((a) => current.appTokens.includes(a.id)).length;
              const open = expanded === cat.id;
              const catLabel = tr(`fence.category.${cat.id as CategoryId}`, cat.label);
              return (
                <View key={cat.id} style={{ borderBottomWidth: 1, borderColor: t.borderSubtle }}>
                  <View style={{ flexDirection: "row", alignItems: "center", minHeight: 56 }}>
                    <AnimatedPressable
                      onPress={() => toggleCategory(cat.id)}
                      haptic="selection"
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: on }}
                      accessibilityLabel={`${catLabel}, ${tr("fence.wholeCategory")}`}
                      style={{ flexDirection: "row", alignItems: "center", gap: 12, flex: 1, minHeight: 56 }}
                    >
                      <View
                        style={{
                          width: 36,
                          height: 36,
                          borderRadius: 10,
                          alignItems: "center",
                          justifyContent: "center",
                          backgroundColor: on ? t.primary : t.track,
                        }}
                      >
                        <Ionicons name={cat.icon as IconName} size={18} color={on ? t.onPrimary : t.textMuted} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Txt variant="headline">{catLabel}</Txt>
                        <Txt variant="caption" tone="muted" numberOfLines={1}>
                          {on ? tr("fence.wholeCategory") : appsOn ? tr("fence.selectedCount", { count: appsOn }) : cat.apps.map((a) => a.name).join(", ")}
                        </Txt>
                      </View>
                      <Ionicons name={on ? "checkmark-circle" : "ellipse-outline"} size={22} color={on ? t.success : t.borderStrong} />
                    </AnimatedPressable>
                    <AnimatedPressable
                      onPress={() => setExpanded(open ? null : cat.id)}
                      accessibilityLabel={tr(open ? "fence.hideCategory" : "fence.showCategory", { category: catLabel })}
                      style={{ width: HIT_TARGET, height: HIT_TARGET, alignItems: "center", justifyContent: "center" }}
                    >
                      <Ionicons name={open ? "chevron-up" : "chevron-down"} size={18} color={t.textMuted} />
                    </AnimatedPressable>
                  </View>
                  {open && (
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, paddingBottom: 12, paddingLeft: 48 }}>
                      {cat.apps.map((a) => (
                        <Chip
                          key={a.id}
                          label={a.name}
                          icon={a.icon as IconName}
                          selected={on || current.appTokens.includes(a.id)}
                          onPress={on ? undefined : () => toggleApp(a.id)}
                        />
                      ))}
                    </View>
                  )}
                </View>
              );
            })}

            {sandbox && (
              <View style={{ marginTop: 16, gap: 8 }}>
                <Badge label={tr("fence.sandboxBadge")} tone="info" />
                <Button label={tr("fence.previewBlock")} kind="secondary" icon="eye-outline" onPress={() => setPreview(true)} />
              </View>
            )}
          </>
        )}
        <Button label={tr("common:done")} onPress={onClose} style={{ marginTop: 20 }} />
      </ScrollView>

      <ShieldOverlay
        visible={preview}
        appName={previewApp?.name ?? null}
        endsAt={new Date(Date.now() + 25 * 60_000)}
        sandbox
        styleId={fenceStyle}
        onReturn={() => setPreview(false)}
      />
    </BottomSheetModal>
  );
}
