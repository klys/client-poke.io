import { SERVER_MESSAGES, TERMS } from "./serverMessageCatalog";
import { localizeServerMessage as localize } from "./serverMessages";

const NAMES = ["Pikachu", "Mr. Mime", "Baygon Azul"];
const fill = (pair: readonly [string, string], side: 0 | 1) =>
  pair[side].replace(/\{(\d)([ntoml]?)\}/g, (_all, index: string, marker: string) => {
    if (marker === "n") return String(Number(index) + 12);
    if (marker === "t") return TERMS[Number(index)][side];
    if (marker === "m") return ["Party is full.", "El equipo está lleno."][side];
    if (marker === "l") return ["name, money", "nombre, dinero"][side];
    return NAMES[Number(index)];
  });

test("every message renders in both languages, whichever one the server wrote", () => {
  const failures: string[] = [];
  SERVER_MESSAGES.forEach((pair) => {
    const en = fill(pair, 0);
    const es = fill(pair, 1);
    ([[en, "es", es], [en, "en", en], [es, "es", es], [es, "en", en]] as const).forEach(([text, language, expected]) => {
      const actual = localize(text, language);
      // English synonyms may share one Spanish sentence; any of them is right.
      const synonym = language === "en" && text === es && localize(actual, "es") === es;
      if (actual !== expected && !synonym) failures.push(`${language}: ${text} -> ${actual} (expected ${expected})`);
    });
  });
  expect(failures).toEqual([]);
});

test("real server sentences", () => {
  expect(localize("Escape Rope can't be used right now.", "es")).toBe("Escape Rope no se puede usar ahora mismo.");
  expect(localize("Aún queda repelente activo (197 pasos restantes).", "en")).toBe("A repellent is still active (197 steps left).");
  expect(localize("Pikachu's Attack rose sharply!", "es")).toBe("¡Subió mucho el Ataque de Pikachu!");
  expect(localize("Pikachu is already badly poisoned!", "es")).toBe("¡Pikachu ya está gravemente envenenado!");
  expect(localize("Wild Pokemon won the battle.", "es")).toBe("Venomon salvaje ganó el combate.");
  expect(localize("Mew was caught, but Your PC storage is completely full.", "es"))
    .toBe("Mew fue capturado, pero: Tu almacenamiento del PC está completamente lleno.");
  expect(localize("An admin updated your name, money", "es")).toBe("Un administrador actualizó estos datos tuyos: nombre, dinero");
});

test("joined sentences are translated one by one", () => {
  expect(localize("Pichu grew to level 5! It learned Rayo! Pichu evolved into Pikachu!", "es"))
    .toBe("¡Pichu subió al nivel 5! ¡Aprendió Rayo! ¡Pichu evolucionó a Pikachu!");
});

test("unknown text is left alone", () => {
  expect(localize("Bienvenido al laboratorio.", "en")).toBe("Bienvenido al laboratorio.");
  expect(localize("", "es")).toBe("");
});
