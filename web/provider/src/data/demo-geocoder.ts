export const TOWN = { name: "Brückstadt", latitude: 51.3, longitude: 9.5 };

/** Streets the made-up town has. Like a real address search, it finds them despite a typo. */
const STREETS = ["mühlgasse", "gerbergasse", "uferstr", "lindenring", "kanalweg", "bahnhofsplatz", "amaltentor"];

/** How many letters have to change to turn one word into the other. */
function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next.push(Math.min(next[j - 1]! + 1, row[j]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1)));
    row = next;
  }
  return row[b.length]!;
}

/** A made-up but steady position for an address: the same street and number always give the same one. */
export function positionOf(address: string): { latitude: number; longitude: number } {
  const line = address.split(",")[0]!.toLowerCase();
  const number = line.match(/\d+\s*[a-z]?$/)?.[0].replace(/\s/g, "") ?? "";
  const typed = line.slice(0, line.length - (line.match(/\d+\s*[a-z]?$/)?.[0].length ?? 0)).replace(/stra(ß|ss)e|str\./g, "str").replace(/[^a-zäöüß]/g, "");
  const street = STREETS.find((known) => distance(known, typed) <= 2) ?? typed;
  let hash = 7;
  for (const letter of `${street} ${number}`) hash = (hash * 31 + letter.charCodeAt(0)) % 1_000_003;
  return { latitude: Number((TOWN.latitude + ((hash % 1000) - 500) / 100_000).toFixed(6)), longitude: Number((TOWN.longitude + (((hash >> 5) % 1000) - 500) / 70_000).toFixed(6)) };
}
