import { useState } from "react";
import { IS_DEMO } from "../data/index.ts";
import { useAnswer, useStore } from "../store.tsx";
import { Button, Confirm, moment, PageTitle, Table, Waiting } from "../ui.tsx";

export function LaunchScreen() {
  const { answer, refusal } = useAnswer("launch", (api) => api.getLaunchPhase({}));
  const { run, goAndTell } = useStore();
  const [asking, setAsking] = useState(false);
  if (!answer) return <Waiting refusal={refusal} />;
  const { isOn, changedAt, changedBy } = answer;
  const change = async () => {
    const refused = await run((api) => api.setLaunchPhase({ isOn: !isOn }));
    if (!refused) { setAsking(false); goAndTell(isOn ? "The launch phase has ended." : "The launch phase is on again.", "launch"); }
    return refused;
  };
  return (
    <>
      <PageTitle>Launch phase</PageTitle>
      <p className="state-line">The launch phase is <strong>{isOn ? "on" : "off"}</strong>. {isOn ? "Everything on Tribeo is free." : "New Events and new Memberships have a price."}</p>
      <p className="hint">{changedAt ? `Changed ${moment(changedAt)} by ${changedBy}.` : "It has been on since the start."} This one switch applies to all Users and Providers at once.</p>
      <h2>What the switch changes</h2>
      <Table caption="What the launch phase changes" heads={["What", "While it is on", "After it is switched off"]} rows={[
        { key: "event", cells: [<strong>New Events</strong>, "Posting Fee of zero", "The Posting Fee is recorded with each new Event"] },
        { key: "member", cells: [<strong>New Memberships</strong>, "Given for free to every User who asks for Pairing", "Only as a monthly subscription in the app stores"] },
      ]} />
      <h2>What stays as it is</h2>
      <ul className="bullets">
        <li>Events that are already published stay free.</li>
        <li>Memberships that are already running are not cut off.</li>
        <li>Searching, liking, accepting and the Event Chat stay free for every User.</li>
      </ul>
      {!IS_DEMO && <p className="note"><strong>This page is not connected yet.</strong> The server has no switch for the launch phase, so nothing can be changed here.</p>}
      <p className="note"><strong>Not ready for real use yet.</strong> This version of Tribeo cannot collect a Posting Fee, and no prices are set. Do not end the launch phase before both are in place.</p>
      {IS_DEMO && <Button look="line" onClick={() => setAsking(true)}>{isOn ? "End the launch phase …" : "Switch the launch phase on again …"}</Button>}
      {asking && (
        <Confirm title={isOn ? "End the launch phase for everyone?" : "Switch the launch phase on again?"} action={isOn ? "End the launch phase" : "Switch it on"} onConfirm={change} onClose={() => setAsking(false)}>
          <p>{isOn ? "From this moment on, each new Event records a Posting Fee, and a new Membership needs a subscription. Published Events and running Memberships stay as they are." : "From this moment on, new Events and new Memberships are free again. Fees already recorded stay recorded."}</p>
        </Confirm>
      )}
    </>
  );
}
