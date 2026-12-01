/**
 * Wächter über die STILLGELEGTEN Abrufe.
 *
 *   node scripts/check-stillgelegt.mjs
 *
 * WARUM ES DAS GIBT (02.12.2026)
 * Lettland ist seit dem 27.08.2026 abgeschaltet, weil latloto.lv hinter einer
 * Cloudflare-Bot-Challenge sitzt. Entscheidung des Inhabers: **nicht löschen,
 * sondern gepflegt und funktionstüchtig halten, als ob das System gezeigt
 * würde** — findet sich eine neue Quelle, soll es sofort wieder mitlaufen.
 *
 * Genau daran hängt das Problem: Ein abgeschalteter Fetcher steht in keiner
 * Laufliste und wird deshalb von KEINER Prüfung mehr berührt. Ändert sich die
 * Schnittstelle, verrottet er still — und das fällt erst an dem Tag auf, an dem
 * man ihn braucht. Dieser Wächter schließt die Lücke.
 *
 * Er fragt die gesperrte Quelle ABSICHTLICH NICHT an. Sie weist gezielt ab; ein
 * täglicher Versuch wäre nur eine Fehlmeldung auf dem Handy, und umgangen werden
 * soll die Sperre ohnehin nicht. Geprüft wird nur, was ohne Netz prüfbar ist.
 *
 * WAS ER PRÜFT
 *   1. Jede Datei in scripts/fetchers/ steht ENTWEDER in FETCHERS ODER in
 *      scripts/stillgelegt.json — keine kann vergessen werden.
 *   2. Jeder stillgelegte Fetcher lädt und hat dieselbe Form wie die laufenden
 *      (meta mit key/kind/label/url, dazu parse() oder fetchDraws()).
 *   3. Sein Datenbestand ist unversehrt: gültiges JSON, erwartete Zeilenzahl,
 *      erwartetes Datum der letzten Ziehung.
 *   4. Der Eintrag ist vollständig ausgefüllt (Grund, Datum, Weg zurück).
 *
 * Rückgabe: 0 = in Ordnung, 1 = etwas ist verrottet.
 */
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dir = dirname(fileURLToPath(import.meta.url));
const FETCHER_DIR = join(__dir, "fetchers");
const DATA_DIR = join(__dir, "..", "data");

let fehler = 0;
const melde = (s) => { console.log("  ✗ " + s); fehler++; };
const ok = (s) => console.log("  ✓ " + s);

/* ── Die Laufliste aus run.mjs lesen, OHNE run.mjs zu importieren ──────────
 * run.mjs startet beim Import sofort alle Abrufe (Schleife auf oberster
 * Ebene). Deshalb hier bewusst Textauswertung statt import: der Wächter darf
 * niemals einen echten Lauf auslösen. */
function laufliste() {
  const q = readFileSync(join(__dir, "run.mjs"), "utf8");
  const block = /const FETCHERS\s*=\s*\[([\s\S]*?)\]/.exec(q);
  if (!block) return null;
  const namen = block[1].split(",").map((s) => s.trim()).filter(Boolean);
  /* Von den Bezeichnern auf die Dateinamen schließen: jeder Import nennt seine
     Datei, also die Zuordnung aus den import-Zeilen holen. */
  const zuDatei = {};
  for (const m of q.matchAll(/import \* as (\w+) from "\.\/fetchers\/([\w-]+)\.mjs"/g)) {
    zuDatei[m[1]] = m[2];
  }
  return { namen, keys: namen.map((n) => zuDatei[n]).filter(Boolean), zuDatei };
}

console.log("Wächter über die stillgelegten Abrufe\n");

const konf = JSON.parse(readFileSync(join(__dir, "stillgelegt.json"), "utf8"));
const still = konf.stillgelegt || [];
const lauf = laufliste();

if (!lauf) {
  melde("FETCHERS in run.mjs nicht lesbar — der Wächter kann nichts vergleichen.");
} else {
  /* ── 1 · Keine Datei darf vergessen werden ───────────────────────────── */
  const dateien = readdirSync(FETCHER_DIR).filter((f) => f.endsWith(".mjs")).map((f) => f.replace(/\.mjs$/, ""));
  const stillKeys = still.map((s) => s.key);
  const vergessen = dateien.filter((k) => !lauf.keys.includes(k) && !stillKeys.includes(k));
  const doppelt = dateien.filter((k) => lauf.keys.includes(k) && stillKeys.includes(k));

  console.log("1 · Zuordnung aller Fetcher-Dateien");
  console.log(`  ${dateien.length} Dateien · ${lauf.keys.length} in FETCHERS · ${stillKeys.length} stillgelegt`);
  if (vergessen.length) melde("weder in FETCHERS noch stillgelegt: " + vergessen.join(", "));
  else ok("jede Datei ist zugeordnet");
  if (doppelt.length) melde("gleichzeitig in FETCHERS UND stillgelegt: " + doppelt.join(", "));

  /* Form der LAUFENDEN Fetcher als Maßstab — nicht geraten, sondern gemessen. */
  const istFunktion = (m) => typeof m.parse === "function" || typeof m.fetchDraws === "function";
  const metaFelder = ["key", "kind", "label", "url"];

  console.log("\n2 · Stillgelegte Abrufe: Form und Bestand");
  for (const s of still) {
    console.log(`  — ${s.key} (${s.label}), still seit ${s.seit}`);

    for (const f of ["grund", "seit", "wieder_aktivieren"]) {
      if (!s[f]) melde(`${s.key}: Feld „${f}" fehlt — eine Stilllegung ohne Begründung ist eine Altlast.`);
    }

    const pfad = join(FETCHER_DIR, s.key + ".mjs");
    if (!existsSync(pfad)) { melde(`${s.key}: scripts/fetchers/${s.key}.mjs FEHLT — der Weg zurück ist damit weg.`); continue; }

    let mod;
    try { mod = await import("./fetchers/" + s.key + ".mjs"); }
    catch (e) { melde(`${s.key}: Modul lädt nicht — ${e.message}`); continue; }

    if (!mod.meta) melde(`${s.key}: kein meta-Export`);
    else {
      const fehlt = metaFelder.filter((f) => !mod.meta[f]);
      if (fehlt.length) melde(`${s.key}: meta ohne ${fehlt.join(", ")}`);
      else ok(`${s.key}: meta vollständig (${metaFelder.join(", ")})`);
      if (mod.meta.key !== s.key) melde(`${s.key}: meta.key lautet „${mod.meta.key}" — stimmt nicht mit dem Eintrag überein`);
    }
    if (!istFunktion(mod)) melde(`${s.key}: weder parse() noch fetchDraws() — so lässt er sich nicht wieder einhängen`);
    else ok(`${s.key}: ${typeof mod.parse === "function" ? "parse()" : "fetchDraws()"} vorhanden`);

    /* ── 3 · Datenbestand unversehrt ─────────────────────────────────── */
    const dp = join(DATA_DIR, s.key + ".json");
    if (!existsSync(dp)) { melde(`${s.key}: data/${s.key}.json fehlt`); continue; }
    let d;
    try { d = JSON.parse(readFileSync(dp, "utf8")); }
    catch (e) { melde(`${s.key}: data/${s.key}.json ist kein gültiges JSON`); continue; }
    if (!Array.isArray(d) || !d.length) { melde(`${s.key}: Datenbestand leer`); continue; }

    const letzte = d[d.length - 1].d;
    if (s.zeilen_erwartet && d.length !== s.zeilen_erwartet)
      melde(`${s.key}: ${d.length} Zeilen, erwartet ${s.zeilen_erwartet} — ein stillgelegter Bestand soll sich NICHT ändern.`);
    else ok(`${s.key}: ${d.length} Zeilen, unverändert`);
    if (s.letzte_ziehung && letzte !== s.letzte_ziehung)
      melde(`${s.key}: letzte Ziehung ${letzte}, erwartet ${s.letzte_ziehung}`);
    else ok(`${s.key}: letzte Ziehung ${letzte}`);
  }
}

console.log("\n" + (fehler === 0
  ? "✅ Die stillgelegten Abrufe sind einsatzbereit — eine neue Quelle genügt."
  : `❌ ${fehler} Problem(e) — ein stillgelegter Abruf ist nicht mehr einsatzbereit.`));
console.log("\nNICHT geprüft: ob die hinterlegte Quelle wieder erreichbar ist. Das ist");
console.log("Absicht — sie weist gezielt ab, und das soll nicht umgangen werden.");
console.log("Eine neue Quelle findet man mit scripts/probe-quellen.mjs, nicht hier.");

process.exit(fehler === 0 ? 0 : 1);
