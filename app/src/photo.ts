import { type ImageSourcePropType, Platform } from "react-native";

/** Picking an own photo works in the browser. On phones it needs expo-image-picker, which is not installed yet. */
export const canPickPhoto = Platform.OS === "web";

/** The photo stays in the memory of this browser tab and is never sent anywhere. null: none picked. */
export function pickPhoto(): Promise<ImageSourcePropType | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.onchange = () => {
      const file = input.files?.[0];
      resolve(file ? { uri: URL.createObjectURL(file) } : null);
    };
    input.oncancel = () => resolve(null);
    input.click();
  });
}
