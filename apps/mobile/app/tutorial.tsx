import React from "react";
import { router } from "expo-router";
import { AppTutorialModal } from "../src/components/tutorial";
import { resolveTutorialCloseAction } from "../src/lib/tutorial-state";

export default function TutorialScreen() {
  return (
    <AppTutorialModal
      visible={true}
      embedded
      onClose={() => {
        if (resolveTutorialCloseAction(router.canGoBack()) === "back") {
          router.back();
        } else {
          router.replace("/(tabs)");
        }
      }}
    />
  );
}
