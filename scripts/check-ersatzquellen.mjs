/**
 * Wächter über die ERSATZQUELLEN.
 *
 *   node scripts/check-ersatzquellen.mjs
 *
 * WARUM ES DAS GIBT (02.12.2026)
 * Die amtliche UK-Ersatzquelle war **drei Monate lang tot**, ohne dass es
 * jemand bemerkte. Am 04.09.2026 gebaut und gegen lottery.co.uk geprüft — die
 * Zuordnung stimmte damals. Danach hat die Quelle ihre Satznamen umbenannt
 * (L9/L10 → L1/L2); seither lieferte der Leser 0 Ziehungen und der Ersatz warf,
 * statt zu tragen. Jeder Archiv-Ausfall kostete eine Fehlmeldung aufs Handy und
 * eine Wiederholung nach fünf Minuten.
 *
 * DER GRUND, WARUM ES NIEMAND SAH, IST DER WICHTIGE TEIL:
 * **Eine Ersatzquelle läuft nur, wenn die erste Quelle ausfällt.** Sie wird also
 * fast nie ausgeführt — und was kein Lauf berührt, verrottet unbemerkt. Genau
 * dieselbe Eigenschaft hat ein stillgelegter Fetcher (siehe
 * check-stillgelegt.mjs); dort war die Lehre schon gezogen, hier nicht.
 *
 * Der Schalter zum Prüfen existierte seit dem ersten Tag: `UK_QUELLE=amtlich`
 * bzw. `IE_QUELLE=amtlich`, im Code kommentiert mit „zum Prüfen von Hand".
 * **Von Hand hat es nach dem 04.09. niemand mehr getan.** Dieses Skript nimmt
 * ihm die Hand ab.
 *
 * WAS ER TUT
 * Findet selbst alle Fetcher mit einem solchen Schalter, zwingt jeden auf seine
 * Ersatzquelle und verlangt, dass dabei brauchbare Ziehungen herauskommen:
 * mindestens eine, Datum als ISO, die richtige Anzahl Zahlen im richtigen
 * Bereich, keine Dubletten. Wo der Bestand dieselbe Ziehung kennt, wird
 * zusätzlich Zahl für Zahl verglichen — eine Ersatzquelle, die ANDERE Zahlen
 * liefert, wäre schlimmer als gar keine.
 *
 * ⚠ Er fragt echte fremde Server. Deshalb NICHT täglich laufen lassen, sondern
 * wöchentlich (so ist er im Workflow eingehängt) oder von Hand.
 *
 * Rückgabe: 0 = alle Ersatzquellen tragen, 1 = mindestens eine trägt nicht.
 */
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dir = dirname(fileURLToPath(import.meta.url));
const FETCHER_DIR = join(__dir, "fetchers");
const DATA_DIR = join(__dir, "..", "data");
const TIMEOUT_MS = 20000;

const BROWSER_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36",
  "Accept": "text/html,text/csv,application/xml,application/json,text/plain,*/*",
  "Accept-Language": "en-GB,en;q=0.8,de;q=0.6"
};

/* Dieselbe Form wie in run.mjs — die Fetcher erwarten { status, ct, bytes, text }. */
async function fetchText(url) {
  const res = await fetch(url, { headers: BROWSER_HEADERS, signal: AbortSignal.timeout(TIMEOUT_MS) });
  const buf = new Uint8Array(await res.arrayBuffer());
  return {
    status: res.status,
    ct: res.headers.get("content-type") || "",
    bytes: buf.length,
    text: new TextDecoder("utf-8", { fatal: false }).decode(buf)
  };
}

/* Die Schalter NICHT hart hinterlegen, sondern aus den Fetchern lesen: so wird
   eine neue Ersatzquelle automatisch mitgeprüft, statt vergessen zu werden. */
function mitErsatzquelle() {
  const treffer = [];
  for (const datei of readdirSync(FETCHER_DIR).filter((f) => f.endsWith(".mjs"))) {
    const q = readFileSync(join(FETCHER_DIR, datei), "utf8");
    const m = /process\.env\.([A-Z0-9_]+_QUELLE)\s*===\s*"amtlich"/.exec(q);
    if (m) treffer.push({ key: datei.replace(/\.mjs$/, ""), schalter: m[1] });
  }
  return treffer;
}

const laden = (key) => {
  const p = join(DATA_DIR, key + ".json");
  if (!existsSync(p)) return [];
  try { return JSON.parse(readFileSync(p, "utf8")); } catch { return []; }
};

let fehler = 0;
const melde = (s) => { console.log("  ✗ " + s); fehler++; };
const ok = (s) => console.log("  ✓ " + s);

const kandidaten = mitErsatzquelle();
console.log("Wächter über die Ersatzquellen\n");
console.log("gefundene Fetcher mit Ersatzquelle: " + (kandidaten.length
  ? kandidaten.map((k) => k.key + " (" + k.schalter + ")").join(", ")
  : "KEINE"));
if (!kandidaten.length) {
  melde("Kein Fetcher mit einem *_QUELLE-Schalter gefunden — entweder gibt es keine Ersatzquelle mehr, oder das Muster hat sich geändert. Beides gehört angesehen.");
}
console.log("");

for (const k of kandidaten) {
  console.log("— " + k.key + ", erzwungen über " + k.schalter + "=amtlich");
  let mod;
  try { mod = await import("./fetchers/" + k.key + ".mjs"); }
  catch (e) { melde(k.key + ": Modul lädt nicht — " + e.message); continue; }
  if (typeof mod.fetchDraws !== "function") { melde(k.key + ": kein fetchDraws() — der Schalter läuft ins Leere"); continue; }

  process.env[k.schalter] = "amtlich";
  let draws;
  try { draws = await mod.fetchDraws({ fetchText, BROWSER_HEADERS }); }
  catch (e) {
    melde(k.key + ": Ersatzquelle TRÄGT NICHT — " + (e && e.message ? e.message : e));
    delete process.env[k.schalter];
    continue;
  }
  delete process.env[k.schalter];

  if (!Array.isArray(draws) || !draws.length) { melde(k.key + ": Ersatzquelle lieferte 0 Ziehungen"); continue; }
  ok(k.key + ": " + draws.length + " Ziehung(en)" + (draws.quelle ? " von " + draws.quelle : ""));

  /* Form prüfen — eine Quelle, die Unsinn liefert, ist kein Ersatz. */
  const sysN = { "uk-lotto": [6, 59], "ie-lotto": [6, 45] }[k.key] || null;
  for (const z of draws.slice(0, 5)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(z.d || "")) { melde(k.key + ": Datum nicht ISO: " + JSON.stringify(z.d)); break; }
    if (!Array.isArray(z.n) || !z.n.length) { melde(k.key + ": " + z.d + " ohne Zahlen"); break; }
    if (new Set(z.n).size !== z.n.length) { melde(k.key + ": " + z.d + " mit Dubletten: " + z.n.join(",")); break; }
    if (sysN && (z.n.length !== sysN[0] || z.n.some((v) => !(v >= 1 && v <= sysN[1])))) {
      melde(k.key + ": " + z.d + " erwartet " + sysN[0] + " Zahlen aus 1–" + sysN[1] + ", bekam " + z.n.join(","));
      break;
    }
  }

  /* Gegen den eigenen Bestand halten: ANDERE Zahlen wären schlimmer als keine. */
  const best = laden(k.key);
  if (!best.length) { console.log("    (kein Bestand zum Vergleichen)"); continue; }
  let gleich = 0; const abw = [];
  for (const z of draws) {
    const t = best.find((b) => b.d === z.d && (z.r === undefined || b.r === z.r));
    if (!t) continue;                       // neuer als der Bestand: kein Befund
    if (t.n.join() === z.n.join()) gleich++;
    else abw.push(z.d + (z.r ? " r" + z.r : "") + ": Ersatz " + z.n.join(",") + " ≠ Bestand " + t.n.join(","));
  }
  if (abw.length) { abw.slice(0, 5).forEach((a) => melde(k.key + ": " + a)); }
  else if (gleich) ok(k.key + ": " + gleich + " überlappende Ziehung(en), Zahl für Zahl gleich");
  else console.log("    (keine Überlappung mit dem Bestand — nur neuere Ziehungen)");
}

console.log("\n" + (fehler === 0
  ? "✅ Alle Ersatzquellen tragen."
  : "❌ " + fehler + " Problem(e) — eine Ersatzquelle trägt nicht. Sie fällt erst auf, wenn die erste Quelle ausfällt: JETZT beheben, nicht dann."));
console.log("\nNICHT geprüft: ob die erste Quelle erreichbar ist (das zeigt der tägliche Lauf)");
console.log("und ob die Ersatzquelle vom GITHUB-RUNNER durchkommt, wenn dieses Skript");
console.log("auf einem anderen Anschluss lief — dafür im Workflow laufen lassen.");

process.exit(fehler === 0 ? 0 : 1);
