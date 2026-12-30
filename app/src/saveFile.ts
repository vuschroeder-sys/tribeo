import { File, Paths } from "expo-file-system";
import { shareAsync } from "expo-sharing";

/** Offers a text as a file, to save it or send it somewhere. Not tried on a phone yet. The browser has its own in saveFile.web.ts. */
export async function saveFile(name: string, text: string): Promise<void> {
  const file = new File(Paths.cache, name);
  file.create({ overwrite: true });
  try {
    await file.write(text);
    await shareAsync(file.uri, { mimeType: "application/json", UTI: "public.json" });
  } finally {
    // The other app may still be reading.
    setTimeout(() => file.exists && file.delete(), 60_000);
  }
}
