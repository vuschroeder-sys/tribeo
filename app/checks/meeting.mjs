/** Steps that several flows about meeting people share. */
export const meetingSteps = ({ check, evaluate, picture, sleep, tap, text, until, has, write }) => ({
  /** The switch is no button, so tap() does not find it. */
  switchPairing: async (label = "Matching") => {
    await evaluate((label) => {
      const control = [...document.querySelectorAll(`[aria-label="${label}"]`)].find((element) => element.offsetParent);
      (control.matches("input") ? control : control.querySelector("input") ?? control).click();
    }, label);
    await sleep(120);
  },
  /** The Pairing Profile up to the wishes. */
  fillProfile: async () => {
    await check("who: the missing answer is named", async () => (await tap("Next")).isOff && await has(/Still missing: a few words about you/));
    await write("Tell it like you would to a friend", "Ich bin neu in der Stadt und lache gern.");
    await picture("profile-who");
    await tap("Next");
    await check("looking: the missing answer is named", () => has(/Still missing: what you are looking for/));
    await write("What are you looking for?", "Jemanden für Konzerte");
    await write("And what not?", "Keine Partys");
    await picture("profile-looking-for");
    await tap("Next");
    await write("What do you like doing?", "Kochen, Klettern");
    await picture("profile-days");
    await tap("Next");
    await check("family: both missing answers are named", async () =>
      (await tap("Next")).isOff && await has(/Still missing: your relationship and whether you have children/));
    await tap("Relationship: Single");
    await tap("Children: None");
    await picture("profile-life");
    await tap("Next");
  },
  /** Jumps to a Pair and gives the first name of the other person, or undefined. */
  findPair: async (button = "Demo: A Match was found", names = /you and (\w+)/i) => {
    await tap(button);
    const found = await until(async () => (await text()).match(names));
    return found && found[1][0].toUpperCase() + found[1].slice(1).toLowerCase();
  },
});
