// Rebuilds data/towns-de.tsv from GeoNames. Needed only to refresh the list:
//   1. Into one new folder, unpack from https://download.geonames.org/export/dump/
//      cities500.zip  -> cities500.txt
//      DE.zip         -> DE.txt
//   2. node scripts/build-town-list.ts <that folder>
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const folder = process.argv[2];
if (!folder) throw new Error("Give the folder with the unpacked GeoNames files.");

const rows = async (file: string) =>
  (await readFile(join(folder, file), "utf8")).split("\n").filter(Boolean).map((line) => line.split("\t"));

const STATES: Record<string, string> = {
  "01": "Baden-Württemberg", "02": "Bayern", "03": "Bremen", "04": "Hamburg", "05": "Hessen",
  "06": "Niedersachsen", "07": "Nordrhein-Westfalen", "08": "Rheinland-Pfalz", "09": "Saarland",
  "10": "Schleswig-Holstein", "11": "Brandenburg", "12": "Mecklenburg-Vorpommern", "13": "Sachsen",
  "14": "Sachsen-Anhalt", "15": "Thüringen", "16": "Berlin",
};
// Places in their own right. City districts (PPLX) and abandoned places are left out.
const KINDS = new Set(["PPL", "PPLA", "PPLA2", "PPLA3", "PPLA4", "PPLA5", "PPLC"]);

// Where GeoNames has an English, Sorbian or official long form instead of the everyday German name.
const GERMAN_NAMES: Record<string, string> = {
  Munich: "München", Nuremberg: "Nürnberg", Meissen: "Meißen", Ibbenbueren: "Ibbenbüren", Dusslingen: "Dußlingen",
  Grossenbrode: "Großenbrode", Tabarz: "Bad Tabarz", "Haldensleben I": "Haldensleben",
  Lubnjow: "Lübbenau", Lubin: "Lübben", Kalawa: "Calau", Huska: "Gaußig",
  "Universitäts- und Hansestadt Greifswald": "Greifswald", "Eisleben Lutherstadt": "Lutherstadt Eisleben",
};

const districts = new Map<string, string>();
for (const row of await rows("DE.txt")) if (row[7] === "ADM3") districts.set(row[12]!, row[1]!);

const towns = (await rows("cities500.txt"))
  .filter((row) => row[8] === "DE" && KINDS.has(row[7]!))
  .map((row) => ({
    id: row[0]!, name: GERMAN_NAMES[row[1]!] ?? row[1]!, state: STATES[row[10]!]!,
    district: districts.get(row[12]!), latitude: row[4]!, longitude: row[5]!, population: Number(row[14]),
  }));

// "region" tells towns of one name apart: the state, plus the district where the state is not enough.
const perState = new Map<string, number>();
const key = (town: (typeof towns)[number]) => `${town.name}|${town.state}`;
for (const town of towns) perState.set(key(town), (perState.get(key(town)) ?? 0) + 1);

const listed = new Set<string>(); // a few places are in GeoNames twice; the larger entry stays
const lines: string[] = [];
for (const town of towns.sort((a, b) => b.population - a.population || Number(a.id) - Number(b.id))) {
  const region = perState.get(key(town))! > 1 && town.district ? `${town.state}, ${town.district}` : town.state;
  if (listed.has(`${town.name}|${region}`)) continue;
  listed.add(`${town.name}|${region}`);
  lines.push([town.id, town.name, region, town.latitude, town.longitude, town.population].join("\t"));
}
const target = fileURLToPath(new URL("../data/towns-de.tsv", import.meta.url));
await writeFile(target, ["geonames_id\tname\tregion\tlatitude\tlongitude\tpopulation", ...lines, ""].join("\n"));
console.log(`${lines.length} towns written to ${target}`);
