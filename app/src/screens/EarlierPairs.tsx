import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import type { EndedPair } from "../data/api";
import { api } from "../data/index";
import { dayOfMoment } from "../dateTexts";
import { t } from "../i18n";
import { Chip, T } from "../ui";
import { BlockUser } from "./Block";
import { ReportUser } from "./ReportSheet";

/**
 * Someone may bother the User and then end the Pair, or the User withdraws because of them. The chat is gone then,
 * and with it the usual way to block or report. `onOverlay` shows something over the whole page.
 */
export function EarlierPairs({ pairs, onOverlay }: { pairs: EndedPair[]; onOverlay: (overlay: ReactNode) => void }) {
  const close = () => onOverlay(null);
  return pairs.map(({ firstName, chatId, personId, eventTitle, startsAt }) => {
    const person = { id: personId, firstName, photo: null };
    const block = () => onOverlay(<BlockUser chatId={chatId} person={person} isPair={false} onDone={close} onClose={close} />);
    const report = () => onOverlay(<ReportUser chatId={chatId} person={person} isOver onBlock={block} onClose={close} />);
    return (
      <View key={chatId} style={{ gap: 8 }}>
        <View>
          <T as="strong">{firstName}</T>
          <T style={styles.small}>{eventTitle}, {dayOfMoment(startsAt)}</T>
        </View>
        <View style={{ flexDirection: "row", gap: 8 }}>
          {api.canBlock && <Chip label={t("block.block")} spoken={t("block.name", { name: firstName })} onPress={block} grow />}
          <Chip label={t("earlierPairs.report")} spoken={t("report.title", { about: firstName })} onPress={report} grow />
        </View>
      </View>
    );
  });
}

const styles = StyleSheet.create({ small: { fontSize: 14.5, lineHeight: 20 } });
