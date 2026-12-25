/**
 * Shows server-authored sentences in the player's language. The wire format is
 * plain text, so this matches the text against serverMessageCatalog.ts and
 * re-renders it. Unknown text (game dialogue, player chat) is returned as is.
 */
import { SERVER_MESSAGES, TERMS } from "./serverMessageCatalog";
import { getActiveLanguage, type Language } from "./index";

type Marker = "" | "n" | "t" | "o" | "m" | "l";
type Rule = { regex: RegExp; slots: number[]; pair: readonly [string, string]; literal: number };

const PLACEHOLDER = /\{(\d)([ntoml]?)\}/g;
const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const TERM_ALTERNATION = TERMS.reduce<string[]>((all, pair) => all.concat(pair), [])
  .sort((a, b) => b.length - a.length)
  .map(escapeRegex)
  .join("|");
// "! " never occurs inside a name, but does separate joined sentences: refusing
// it stops one template from swallowing "A grew to level 5! It learned B!".
const FREE_TEXT = "((?:(?!! ).)+?)";

function slotPattern(marker: Marker) {
  if (marker === "n") return "(-?\\d[\\d.,]*)";
  if (marker === "t") return `(${TERM_ALTERNATION})`;
  if (marker === "m") return "(.+)";
  return FREE_TEXT;
}

function compile(source: string, pair: readonly [string, string]): Rule {
  const slots: number[] = [];
  let pattern = "";
  let cursor = 0;
  let literal = 0;
  source.replace(PLACEHOLDER, (match, index: string, marker: Marker, offset: number) => {
    const text = source.slice(cursor, offset);
    pattern += escapeRegex(text) + slotPattern(marker);
    literal += text.length;
    slots.push(Number(index));
    cursor = offset + match.length;
    return match;
  });
  literal += source.length - cursor;
  return { regex: new RegExp(`^${pattern}${escapeRegex(source.slice(cursor))}$`), slots, pair, literal };
}

const exact = new Map<string, readonly [string, string]>();
let rules: Rule[] | null = null;

function getRules() {
  if (!rules) {
    const compiled: Rule[] = [];
    SERVER_MESSAGES.forEach((pair) => {
      pair.forEach((source) => {
        if (source.includes("{")) compiled.push(compile(source, pair));
        else exact.set(source, pair);
      });
    });
    // Most literal text first, so specific sentences win over generic shapes.
    rules = compiled.sort((a, b) => b.literal - a.literal);
  }
  return rules;
}

const termIndex = new Map<string, readonly [string, string]>();
TERMS.forEach((pair) => pair.forEach((word) => termIndex.set(word, pair)));

const languageIndex = (language: Language) => (language === "es" ? 1 : 0);

function localizeTerm(value: string, language: Language) {
  return termIndex.get(value)?.[languageIndex(language)] ?? value;
}

function localizeWhole(text: string, language: Language): string | null {
  const compiled = getRules();
  const target = languageIndex(language);
  const known = exact.get(text);
  if (known) return known[target];

  for (const rule of compiled) {
    const match = rule.regex.exec(text);
    if (!match) continue;
    const values = new Map<number, string>();
    rule.slots.forEach((slot, position) => values.set(slot, match[position + 1]));
    return rule.pair[target].replace(PLACEHOLDER, (_all, index: string, marker: Marker) => {
      const value = values.get(Number(index)) ?? "";
      if (marker === "n") return value;
      if (marker === "t" || marker === "o") return localizeTerm(value, language);
      if (marker === "l") return value.split(", ").map((word) => localizeTerm(word, language)).join(", ");
      if (marker === "m") return localizeText(value, language);
      // Free text is a name; the only one the server invents is the wild side's.
      return exact.get(value) && value === "Wild Pokemon" ? exact.get(value)![target] : value;
    });
  }
  return null;
}

function localizeText(text: string, language: Language): string {
  const whole = localizeWhole(text, language);
  if (whole !== null) return whole;
  // Some results join several sentences ("X grew to level 5! It learned Y!").
  const sentences = text.match(/.+?[.!?]+(?= |$)/g);
  if (!sentences || sentences.length < 2 || sentences.map((s) => s.trim()).join(" ") !== text) return text;
  const localized = sentences.map((sentence) => localizeWhole(sentence.trim(), language));
  return localized.some((sentence) => sentence === null) ? text : localized.join(" ");
}

const cache = new Map<string, string>();

/** `text` in the player's language, or unchanged when it isn't a known server message. */
export function localizeServerMessage(text: string, language: Language = getActiveLanguage()): string {
  if (typeof text !== "string" || !text) return text;
  const key = `${language}:${text}`;
  let result = cache.get(key);
  if (result === undefined) {
    result = localizeText(text, language);
    if (cache.size > 1000) cache.clear();
    cache.set(key, result);
  }
  return result;
}
