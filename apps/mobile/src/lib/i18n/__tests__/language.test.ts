import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveLanguage, type LanguagePreference } from "../language";

test("auto follows the device language, whatever its region", () => {
  assert.equal(resolveLanguage("auto", ["es-ES"]), "es");
  assert.equal(resolveLanguage("auto", ["ca-ES", "es-ES"]), "ca");
  assert.equal(resolveLanguage("auto", ["en-GB"]), "en");
});

test("auto skips device languages without a catalog", () => {
  assert.equal(resolveLanguage("auto", ["eu-ES", "es-ES"]), "es");
  assert.equal(resolveLanguage("auto", ["fr-FR"]), "en");
  assert.equal(resolveLanguage("auto", []), "en");
});

test("an explicit choice beats the device", () => {
  assert.equal(resolveLanguage("ca", ["es-ES"]), "ca");
  assert.equal(resolveLanguage("en", ["es-ES"]), "en");
});

test("a missing or unknown stored value behaves like auto", () => {
  assert.equal(resolveLanguage(undefined, ["es-ES"]), "es");
  assert.equal(resolveLanguage("de" as LanguagePreference, ["ca-ES"]), "ca");
});
