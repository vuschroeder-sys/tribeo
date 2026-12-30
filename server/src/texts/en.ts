/** Everything the server itself says to Users and Providers, in English. Refusals are translated by the app and the websites. */
export const en = {
  confirmLogin: (link: string) => ({
    subject: "Confirm your email address for Tribeo",
    text: `Please confirm your email address and choose your password:\n${link}\n\nIf you did not register, you can ignore this email.`,
  }),
  loginExists: () => ({
    subject: "You already have a Tribeo Login",
    text: "Someone, probably you, tried to register with this address. It already has a Login, so please sign in instead. If it was not you, you can ignore this email.",
  }),
  loginDeleted: (ground: Ground, statement: Statement, months: number) => ({
    subject: "Your Tribeo Login has been deleted",
    text: `We have deleted your Tribeo Login with everything that belonged to it.

Ground: ${{
      criminal_conduct: "criminal conduct", under_18: "being under 18", false_identity: "a false identity", explicit_photo: "a sexually explicit photo",
    }[ground]}
${reasons(statement)}

We keep this statement and your email address for ${months} months.`,
  }),
  photoRemoved: (statement: Statement, months: number) => ({
    subject: "Your photo on Tribeo has been removed",
    text: `We have removed your photo from Tribeo. Your account stays as it is.
${reasons(statement)}

You can add another photo at any time. Until then, Tribeo does not look for new Pairs for you.

We keep this statement and your email address for ${months} months.`,
  }),
  /** The page behind the link in the first email. */
  confirmPage: {
    choose: "Choose a password (at least 8 characters)",
    repeat: "Repeat it",
    confirm: "Confirm my email address",
    done: "Your email address is confirmed. You can sign in now.",
    notTheSame: "The two passwords are not the same.",
    length: "The password must have 8 to 200 characters.",
    linkNotValid: "This link is no longer valid. Please register again to get a new one.",
  },
};

/** What an Admin wrote stays as it is, in whatever language. */
const reasons = (statement: Statement) => `
What happened:
${statement.facts}

The rule that was broken:
${statement.ruleBroken}

A person at Tribeo decided this, not a machine.

How to contest it:
${statement.howToContest}`;

export interface Statement { facts: string; ruleBroken: string; howToContest: string }
export type Ground = "criminal_conduct" | "under_18" | "false_identity" | "explicit_photo";
export type Texts = typeof en;
