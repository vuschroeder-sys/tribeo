import { type ComponentRef, type ReactNode, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery, useStore } from "../data/hooks";
import { api } from "../data/index";
import type { Chat, Message, Person } from "../data/meeting";
import { dayOf, shortDay, timeOf } from "../dates";
import { color, font, noBrowserFrame } from "../theme";
import { Button, Confirm, Icon, Notice, Page, Portrait, Sheet, sidePadding, T, TextButton, TopLine } from "../ui";
import { DemoStrip } from "./DemoStrip";
import { pairRule } from "./MeetSection";
import { ReportSheet } from "./ReportSheet";

/** An Event Chat or a Pair Chat. Text only. */
export function ChatScreen({ chatId, backTo, onBack }: { chatId: string; backTo: string; onBack: () => void }) {
  const { data } = useQuery(async (api) => ({ chat: await api.getChat({ chatId }) }), [chatId]);
  const [overlay, setOverlay] = useState<ReactNode>(null);
  const { run } = useStore();
  const close = () => setOverlay(null);
  const chat = data?.chat;
  const { pairedWith } = chat ?? {};

  const report = (person: Person) => setOverlay(<ReportSheet chatId={chatId} person={person} onClose={close} />);
  const leave = () => {
    if (!chat) return;
    const { occurrenceId } = chat.event;
    setOverlay(pairedWith ? (
      <Confirm title={`End your Pair with ${pairedWith.firstName}?`} action="End the Pair" stay="Stay a Pair" onClose={close}
        lines={[`The chat is deleted at once, for you and for ${pairedWith.firstName}.`, "You will not be paired with each other at this Event again. Tribeo keeps looking for someone else for you."]}
        onConfirm={async () => {
          await run((api) => api.optOut({ chatId }));
          onBack();
        }} />
    ) : (
      <Confirm title="Leave this chat?" action="Leave" lines={["You can come back from the Event’s page while the Event is open."]} onClose={close}
        onConfirm={async () => {
          await run((api) => api.leaveEventChat({ occurrenceId }));
          onBack();
        }} />
    ));
  };
  const more = () => pairedWith && setOverlay(
    <Sheet title={pairedWith.firstName} onClose={close}>
      <Button title="End this Pair" onPress={leave} />
      <TextButton label={`Report ${pairedWith.firstName}`} onPress={() => report(pairedWith)} />
    </Sheet>,
  );
  const showPerson = (person: Person) => setOverlay(
    <Sheet title={person.firstName} onClose={close}>
      <View style={{ alignItems: "center", paddingVertical: 8 }}><Portrait person={person} size={160} /></View>
      <TextButton label={`Report ${person.firstName}`} onPress={() => report(person)} />
    </Sheet>,
  );

  return (
    <Page tone="list">
      <View style={sidePadding}>
        <TopLine back={backTo} onBack={onBack} right={chat && <TextButton label={pairedWith ? "More" : "Leave chat"} onPress={pairedWith ? more : leave} />} />
      </View>
      {data && !chat && (
        <View style={sidePadding}>
          <Notice>This chat is gone. When a Pair ends, its chat is deleted for both.</Notice>
          <Button title="Back" onPress={onBack} />
        </View>
      )}
      {chat && <Conversation chat={chat} onPerson={showPerson} />}
      {overlay}
    </Page>
  );
}

function Conversation({ chat, onPerson }: { chat: Chat; onPerson: (person: Person) => void }) {
  const { run } = useStore();
  const { bottom } = useSafeAreaInsets();
  const { chatId, event, pairedWith, endsAt, members, messages } = chat;
  const [text, setText] = useState("");
  const list = useRef<ComponentRef<typeof ScrollView>>(null);
  const canSend = !!text.trim();
  const send = () => {
    if (!canSend) return;
    setText("");
    run((api) => api.sendMessage({ chatId, text: text.trim() }));
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View style={styles.head}>
        {pairedWith ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 14, ...sidePadding }}>
            <Portrait person={pairedWith} size={72} />
            <View style={{ flex: 1 }}>
              <T as="title" style={{ fontSize: 28, lineHeight: 30 }}>{pairedWith.firstName}</T>
              <T>{event.title}, {shortDay(dayOf(event.startsAt))}</T>
            </View>
          </View>
        ) : (
          <>
            <View style={sidePadding}>
              <T as="title" style={{ fontSize: 26, lineHeight: 28 }}>{event.title}</T>
              <T>Event Chat · {shortDay(dayOf(event.startsAt))}, {timeOf(event.startsAt)}</T>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[sidePadding, { gap: 14, paddingTop: 10 }]}>
              {members.map((person) => (
                <Pressable key={person.id} accessibilityRole="button" accessibilityLabel={`About ${person.firstName}`} onPress={() => onPerson(person)} style={{ alignItems: "center", gap: 2 }}>
                  <Portrait person={person} size={52} />
                  <T style={{ fontSize: 13.5, lineHeight: 18 }}>{person.firstName}</T>
                </Pressable>
              ))}
            </ScrollView>
          </>
        )}
      </View>

      <ScrollView ref={list} style={{ flex: 1 }} keyboardShouldPersistTaps="handled" contentContainerStyle={[sidePadding, { paddingVertical: 14, gap: 10 }]}
        onContentSizeChange={() => list.current?.scrollToEnd({ animated: false })}>
        {pairedWith && <T style={styles.rule}>{pairRule(endsAt)}</T>}
        {pairedWith && !messages.length && <T as="strong" style={{ textAlign: "center", paddingVertical: 16 }}>Say hello to {pairedWith.firstName}!</T>}
        {messages.map((message) => <Bubble key={message.id} message={message} showName={!pairedWith} />)}
      </ScrollView>

      <View style={[sidePadding, { gap: 8, paddingTop: 4, paddingBottom: Math.max(bottom, 12) }]}>
        {api.meetingDemo && <DemoStrip demo={api.meetingDemo} occurrenceId={event.occurrenceId} jumps={pairedWith ? ["dayLater"] : []} />}
        <View style={styles.write}>
          <TextInput value={text} onChangeText={setText} accessibilityLabel="Write a message" placeholder="Write a message" placeholderTextColor={color.soft}
            maxLength={1000} submitBehavior="submit" returnKeyType="send" onSubmitEditing={send} style={styles.input} />
          <Pressable accessibilityRole="button" accessibilityLabel="Send" disabled={!canSend} onPress={send} style={[styles.send, !canSend && { backgroundColor: color.range }]}>
            <Icon name="send" tint={canSend ? color.onAccent : color.ink} weight={2.6} />
          </Pressable>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

function Bubble({ message: { from, text, sentAt }, showName }: { message: Message; showName: boolean }) {
  const ink = from ? color.body : color.onAccent;
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8, justifyContent: from ? "flex-start" : "flex-end" }}>
      {from && showName && <Portrait person={from} size={34} />}
      <View style={[styles.bubble, from ? styles.theirs : styles.mine]}>
        {from && showName && <T as="label" style={{ fontSize: 14, lineHeight: 18 }}>{from.firstName}</T>}
        <T style={{ color: ink, fontSize: 16, lineHeight: 22 }}>{text}</T>
        <T style={{ color: ink, fontSize: 12.5, lineHeight: 16, textAlign: "right" }}>{timeOf(sentAt)}</T>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  head: { paddingBottom: 12, borderBottomWidth: 1.5, borderBottomColor: color.line },
  rule: { fontSize: 14.5, lineHeight: 20, textAlign: "center", backgroundColor: color.sheet, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 8, overflow: "hidden" },
  bubble: { maxWidth: "78%", borderRadius: 22, paddingHorizontal: 15, paddingTop: 9, paddingBottom: 7 },
  theirs: { backgroundColor: color.onAccent, borderBottomLeftRadius: 6 },
  mine: { backgroundColor: color.accent, borderBottomRightRadius: 6 },
  write: { flexDirection: "row", alignItems: "center", backgroundColor: color.onAccent, borderRadius: 28, borderWidth: 2, borderColor: color.line, paddingLeft: 16, paddingRight: 4 },
  input: { flex: 1, minWidth: 0, height: 50, fontFamily: font.medium, fontSize: 16, color: color.body, ...noBrowserFrame },
  send: { width: 44, height: 44, borderRadius: 22, backgroundColor: color.accent, alignItems: "center", justifyContent: "center", marginLeft: 8 },
});
