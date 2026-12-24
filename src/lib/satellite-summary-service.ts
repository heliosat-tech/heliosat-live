/** Gathers what satellite-summary.ts needs: the archive of past orbits, the present one, the Sun and the files of the drag model. */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fetchSatelliteOrbits } from "@/services/celestrakService";
import { historyOf, withCurrent } from "./current-orbit";
import { readDragTable, type DragTableFile } from "./drag-model";
import type { SolarFile } from "./drag-forecast";
import type { Catalogue } from "./drag-plan";
import { readUsual, type UsualFile } from "./drag-source";
import { getOrbitHistory, HistoryError } from "./orbit-history-service";
import { getSolarOutlook } from "./solar-outlook-service";
import { summarise, type SatelliteSummary } from "./satellite-summary";

// Listed under outputFileTracingIncludes in next.config.ts, so that they travel with the function.
const read = async <T>(name: string) => JSON.parse(await readFile(path.join(process.cwd(), "public", "research", "drag", `${name}.json`), "utf8")) as T;
async function readFiles() {
  const [model, solar, usual, catalogue] = await Promise.all([read<DragTableFile>("model"), read<SolarFile>("solar"), read<UsualFile>("usual"), read<Catalogue>("satellites")]);
  return { table: readDragTable(model), solar, usual: readUsual(usual), rows: new Map(catalogue.rows.map(row => [row[0], row])) };
}
let files: ReturnType<typeof readFiles> | null = null;

export async function getSatelliteSummary(id: number, call: Parameters<typeof getOrbitHistory>[1] = {}): Promise<SatelliteSummary> {
  files ??= readFiles().catch(error => { files = null; throw error; });
  const [{ table, solar, usual, rows }, live, current, archive] = await Promise.all([files, getSolarOutlook().catch(() => null), fetchSatelliteOrbits([id]).catch(() => null),
    getOrbitHistory(id, call).then(history => history.sets.t.length ? { history } : { error: new HistoryError("There is no public orbit for this number.", 404) }, (error: unknown) => ({ error }))]);
  const tle = current?.tles[0];
  if ("error" in archive && !tle) throw archive.error;
  const history = "error" in archive ? historyOf(id, tle!) : withCurrent(archive.history, tle);
  if (!history.sets.t.length) throw new HistoryError("There is no public orbit for this number.", 404);
  return summarise({ history, table, solar, usual, row: rows.get(id) ?? null, live, now: Date.now(), partial: "error" in archive });
}
