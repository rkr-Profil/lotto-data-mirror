/**
 * Fetcher: LV Latloto 5/38 — multilotto.com Ergebnisliste (server-gerendert, alle
 * Ziehungen ab Juni 2026 auf EINER Seite). Bonusball wird nicht geführt (Modell 5/38,
 * sid 12 hat in der App kein n2/k2).
 *
 * UMGESTELLT AM 02.12.2026. Vorher: latloto.lv (amtlich). Diese Quelle weist seit Ende
 * August 2026 JEDEN geprüften Pfad mit HTTP 403 ab (Cloudflare-Bot-Challenge) —
 * Startseite, Statistik, Ergebnis-Detailseite, Archiv. Der Server läuft und weist
 * gezielt ab; **umgangen wird das nicht.**
 *
 * ⚠ Damit ist Lettland das EINZIGE System auf einer nicht-amtlichen Quelle. Vom Inhaber
 * am 02.12.2026 ausdrücklich so entschieden, vermerkt in
 * docs/PRUEFBERICHT_daten-amtlich_2026-11-21.md (Haupt-Repo) und BEFUNDE Nr. 44.
 *
 * Vor der Übernahme geprüft: 19 Ziehungen überschneiden sich mit unserem Bestand aus
 * der amtlichen Ära — **19 von 19 identisch**. Die zehn jüngsten zusätzlich gegen
 * lotteryguru.com gehalten, Zahl für Zahl gleich.
 *
 * Der Weg zurück ist absichtlich kurz: `lvLatloto()` liegt unverändert in util.mjs.
 * Kommt latloto.lv je wieder durch (die Sondierung führt es als Kontrolle mit), genügt
 * es, Import und `parse` hier umzustellen.
 */
import { lvMultilotto } from "../lib/util.mjs";

export const meta = {
  key: "lv-latloto",
  label: "Lettland Latloto 5/38",
  url: "https://www.multilotto.com/results/latvia-latloto535",
  kind: "html"
};

export function parse(html) {
  return lvMultilotto(html, 38);
}
