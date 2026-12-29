// © 2026 Koffelov · Reset Radar · See LICENSE.md for terms.
// Enrich the published data as well as clients that opened during a delayed run.
import {readFile, writeFile} from "node:fs/promises";
import {fetchObservation, mergeObservation} from "../web/observations.mjs";

const file = new URL("../web/data.json",import.meta.url);
const report = JSON.parse(await readFile(file,"utf8"));
const observation = await fetchObservation().catch(()=>{
  console.log("::warning::LunarWerx unavailable or stale. Keeping the RSS report.");
});
if (observation?.record) {
  const updated = mergeObservation(report,observation.record,Date.now());
  if (updated !== report) {
    await writeFile(file, JSON.stringify(updated,null,2)+"\n");
    console.log("Added public reset observation at", observation.record.at);
  }
}
