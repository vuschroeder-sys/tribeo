import { api } from "../data/index";
import { color } from "../theme";
import { Button, Sheet, T } from "../ui";

/** Shown when a server answers without the real AI. */
export const TEST_SERVER_NOTE = "Test server: simple word matching, not the real AI yet";

const TEXTS = {
  request: {
    does: "An AI compares your words with the Events of this Search. You then see only the Events that fit, the best fit first.",
    reads: "your words and the texts of the Events. Not your name, your profile or your town.",
    kept: "not your words. They are gone when you clear them or close the app.",
  },
  pairing: {
    does: "At an Event where you switch Pairing on, an AI compares your Pairing Profile with those of others there who did the same, to find one person who suits you.",
    reads: "what you write here, your family status and your education. Not your name, photo, gender or age, and nothing from the Dating Section.",
    kept: "Tribeo keeps your Pairing Profile until you change it or delete your account. The AI company does not keep it. No other User ever sees it.",
  },
};

/** What happens with words an AI reads: who reads them, where, and what is kept (SPEC.md, Data residency and vendors). */
export function AiExplanation({ about, onClose }: { about: keyof typeof TEXTS; onClose: () => void }) {
  const { does, reads, kept } = TEXTS[about];
  const standInNote = about === "request" ? api.standInNote : api.meetingDemo && "Demo: no AI reads this yet";
  return (
    <Sheet title="How it works" onClose={onClose}>
      <T>{does}</T>
      <T><T as="strong">What it reads:</T> {reads}</T>
      <T><T as="strong">Who runs it:</T> the company TypeSafe, with its model Jev, in the United States. The EU’s standard contractual clauses protect the transfer.</T>
      <T><T as="strong">What is kept:</T> {kept}</T>
      {!!standInNote && <T style={{ color: color.soft }}>{standInNote}. Your words stay on this device.</T>}
      <Button title="Got it" onPress={onClose} />
    </Sheet>
  );
}
