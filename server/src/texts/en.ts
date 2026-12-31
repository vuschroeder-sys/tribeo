/** Everything the server itself says to Users and Providers, in English. Refusals are translated by the app and the websites. */
export const en = {
  confirmLogin: (link: string) => ({
    subject: "Confirm your email address for Tribeo",
    text: `Please confirm your email address and choose your password:\n${link}\n\nIf you did not register, you can ignore this email.`,
  }),
  resetPassword: (link: string) => ({
    subject: "Choose a new password for Tribeo",
    text: `You can choose a new password here:\n${link}\n\nThe link works once and for one hour. If you did not ask for it, you can ignore this email. Your password stays as it is.`,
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
  /** In every Data Export, whether or not there is such a thing about this User. */
  exportNotes: [
    "This file contains what Tribeo has stored about you as a User.",
    "Not contained, because it concerns other people: what others wrote in chats, Reports others may have filed about you, and Blocks others may have set. If you want to know about these, write to the contact address in the terms.",
    "To find a Pair, Tribeo compares people who are going to the same Event. The file names these comparisons only for your Pairs. Others are not contained, because they could tell something about the other person. Tribeo deletes them with the chats of the Event. Of the comparisons for your Pairs you see only the overall score, not the two values it was made from.",
    "Names of other people are left out, also where you have met, blocked or reported somebody. You see the Event instead.",
    "So that the AI does not cost too much, Tribeo counts your searches with words for up to 24 hours, and adds up for up to 30 days what the AI has cost for you. Both are stored under a code that only the server can match to your account, and are not contained here.",
    "A Provider account with the same email address is not contained.",
  ],
  exportPhotoMissing: "You have a photo, but it could not be read just now, so it is missing here. Please try again later.",
  /** The pages behind the links in the emails, where a password is chosen. */
  passwordPage: {
    choose: "Choose a password (at least 8 characters)",
    repeat: "Repeat it",
    notTheSame: "The two passwords are not the same.",
    length: "The password must have 8 to 200 characters.",
  },
  confirmPage: {
    submit: "Confirm my email address",
    done: "Your email address is confirmed. You can sign in now.",
    linkNotValid: "This link is no longer valid. Please register again to get a new one.",
  },
  resetPage: {
    submit: "Save my new password",
    done: "Your new password is saved. You can sign in with it now.",
    linkNotValid: "This link is no longer valid. Please ask for a new one.",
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
