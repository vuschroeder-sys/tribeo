import type { ImageSourcePropType } from "react-native";
import type { Category } from "./data/api";

interface CategoryLook {
  drawing: ImageSourcePropType;
  pickedDrawing: ImageSourcePropType;
  /** Middle of the name on the drawing, from 0 to 1. */
  label: { x: number; y: number; size: number };
}

/** Width divided by height of every drawing. */
export const DRAWING_RATIO = 216 / 162;

// The names, also as they are broken into lines on the drawings, are in texts/.
// The Tribeo figures. Placeholders until the final ones come; README.md says what matching files need.
export const categoryLook: Record<Category, CategoryLook> = {
  culture_stage: {
    drawing: require("../assets/drawings/culture_stage.png"),
    pickedDrawing: require("../assets/drawings/culture_stage-picked.png"),
    label: { x: 0.5, y: 0.673, size: 17 },
  },
  going_out_social: {
    drawing: require("../assets/drawings/going_out_social.png"),
    pickedDrawing: require("../assets/drawings/going_out_social-picked.png"),
    label: { x: 0.5, y: 0.747, size: 16 },
  },
  sport_outdoors: {
    drawing: require("../assets/drawings/sport_outdoors.png"),
    pickedDrawing: require("../assets/drawings/sport_outdoors-picked.png"),
    label: { x: 0.5, y: 0.63, size: 16.5 },
  },
  learning_creative: {
    drawing: require("../assets/drawings/learning_creative.png"),
    pickedDrawing: require("../assets/drawings/learning_creative-picked.png"),
    label: { x: 0.444, y: 0.691, size: 17 },
  },
  business_networking: {
    drawing: require("../assets/drawings/business_networking.png"),
    pickedDrawing: require("../assets/drawings/business_networking-picked.png"),
    label: { x: 0.5, y: 0.728, size: 17 },
  },
  community_engagement: {
    drawing: require("../assets/drawings/community_engagement.png"),
    pickedDrawing: require("../assets/drawings/community_engagement-picked.png"),
    label: { x: 0.403, y: 0.722, size: 14.5 },
  },
  kids_family: {
    drawing: require("../assets/drawings/kids_family.png"),
    pickedDrawing: require("../assets/drawings/kids_family-picked.png"),
    label: { x: 0.505, y: 0.586, size: 16 },
  },
  other: {
    drawing: require("../assets/drawings/other.png"),
    pickedDrawing: require("../assets/drawings/other-picked.png"),
    label: { x: 0.5, y: 0.753, size: 19 },
  },
};
