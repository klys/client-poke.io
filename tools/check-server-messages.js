/**
 * Lists player-facing sentences in server-poke.io that have no entry in
 * src/i18n/serverMessageCatalog.ts (they would show untranslated).
 * Reads the server location from contracts.json. Exits 1 when any is missing.
 */
const fs = require("fs");
const path = require("path");
const ts = require("typescript");

const root = path.resolve(__dirname, "..");
const { backend_location: server } = JSON.parse(fs.readFileSync(path.join(root, "contracts.json"), "utf8"));

const catalogModule = { exports: {} };
new Function("exports", "module", ts.transpile(
  fs.readFileSync(path.join(root, "src/i18n/serverMessageCatalog.ts"), "utf8"),
  { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2019 }
))(catalogModule.exports, catalogModule);
const skeleton = (text) => text.trim().replace(/\{\d[ntoml]?\}/g, "\0");
const known = new Set(catalogModule.exports.SERVER_MESSAGES.flat().map(skeleton));

// Files and strings that never reach a player: data tables, logs, staff tools.
const SKIPPED_FILES = new Set([
  "DBInit", "DesignerSectionStore", "heldItems", "MailService", "MaintenanceReport", "MaintenanceRunner",
  "MapAssetStore", "PlayableMapsState", "PlayableMapsStore", "PokecraftApiClient", "RxdataUploadStore",
  "townMapData", "essentialsScriptAdapters", "player", "TradeExecutor", "Housing"
]);
const STAFF_ONLY = new RegExp([
  "designer", "map designer", "admin tools", "moderator tools", "playable map", "[Mm]ap asset", "baked map",
  "selected user", "valid user", "User not found", "load users", "Saved location", "^Updated ", "^Reset ",
  "^Deleted ", "^Disconnected ", "Wait for the battle to end", "delete your own account", "recovery email",
  "Recovery email|Recovery link|Password recovery email sent", "disconnect yourself", "not connected right now",
  "disconnect that trainer", "game variables( updated)?\\.$", "that trainer's", "item and map catalog",
  "live online status", "roles? ", "role\\.$", "maintenance", "report (right now|for|emailed)", "Report emailed",
  "destination email", "SMTP", "send the email", "rxdata", "message is empty", "message is too long \\(",
  "[Gg]lobal (message delivered|settings)", "send the global message", "API key", "scope", "Expiry",
  "online map activity", "search trades", "load that trade\\.", "save that note", "change that restriction",
  "trade reports", "Section has no saved", "that report", "Money must|Push depth must", "refresh the (updated|reset) user",
  "Password updated for", "update the password right now", "^Game variables updated", "Unknown species", "^Role ", "Redis", "access to|Gameplay access", "^Unknown role",
  "^Conditional Branch", "^Entering Door"
].join("|"));
// Seed data, box names, the controls help dialogue and composed identifiers.
const NOT_MESSAGES = /^(\0[ :/|(]+\0\)?|\0 \(\0\)|\0::\0|\0 \0:\0|\0x \0|Box (\0|1)|Focus Band|Zapatos Nike|Los zapatos .*|Arepa de .*|Restores a .*|Baya Aranja|A bright berry.*|Nación Ball|A ball for .*|Controles de PokeCraft.*|Pulsa Espacio .*|En los diálogos.*|Camina sobre .*|Sp\. (Atk|Def)|An admin|You need \0 gym medal\0 to .*)$/;

const files = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const full = path.join(dir, entry.name);
  if (entry.isDirectory()) return entry.name === "generated" ? [] : files(full);
  return entry.name.endsWith(".ts") && !SKIPPED_FILES.has(entry.name.slice(0, -3)) ? [full] : [];
});

let missing = 0;
for (const file of ["Server", "components"].flatMap((dir) => files(path.join(server, dir)))) {
  const source = ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
  const visit = (node) => {
    if (ts.isImportDeclaration(node)) return;
    if (ts.isCallExpression(node) && /^console\./.test(node.expression.getText(source))) return;
    let text = null;
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) text = node.text;
    else if (ts.isTemplateExpression(node)) {
      text = node.head.text + node.templateSpans.map((span) => "\0" + span.literal.text).join("");
    }
    text = text && text.trim();
    if (text && /\s/.test(text) && /^[A-Z¡¿"\0]/.test(text) && /[a-záéíóú]{2}|\0/.test(text) &&
        !known.has(text) && !STAFF_ONLY.test(text) && !NOT_MESSAGES.test(text)) {
      const { line } = source.getLineAndCharacterOfPosition(node.getStart(source));
      console.log(`${path.relative(server, file)}:${line + 1}  ${text.replace(/\0/g, "{…}")}`);
      missing += 1;
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
}
console.log(missing ? `\n${missing} server message(s) missing from serverMessageCatalog.ts` : "All player-facing server messages are translated.");
process.exit(missing ? 1 : 0);
