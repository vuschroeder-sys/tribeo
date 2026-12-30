import { type ImageSourcePropType, Platform } from "react-native";

/** Picking an own photo works in the browser. On phones it needs expo-image-picker, which is not installed yet. */
export const canPickPhoto = Platform.OS === "web";

/** Longer sides are made smaller: enough for a phone, and far below what the server takes. */
const LONGEST_SIDE = 1200;

/** The picked photo, made smaller, in the memory of this browser tab. null: none picked. */
export async function pickPhoto(): Promise<ImageSourcePropType | null> {
  const file = await new Promise<File | null>((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.oncancel = () => resolve(null);
    input.click();
  });
  if (!file) return null;
  const photo = await drawSmaller(file).catch(() => null);
  if (!photo) throw new Error("This photo cannot be read. Please pick a JPEG or PNG.");
  return { uri: URL.createObjectURL(photo) };
}

/** Drawing it anew also leaves the place and time of the photo behind. */
async function drawSmaller(file: File): Promise<Blob | null> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, LONGEST_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((done) => canvas.toBlob(done, "image/jpeg", 0.85));
}
