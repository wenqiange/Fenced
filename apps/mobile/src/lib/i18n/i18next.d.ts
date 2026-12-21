import type { Catalog } from "./resources";

// Types every key against the English catalog: a typo in `t("…")` fails tsc.
declare module "i18next" {
  interface CustomTypeOptions {
    defaultNS: "common";
    resources: Catalog;
  }
}
