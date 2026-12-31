import type { Statement, Texts } from "./en.ts";

/** The same in German, with "du". */
export const de: Texts = {
  confirmLogin: (link) => ({
    subject: "Bestätige deine E-Mail-Adresse für Tribeo",
    text: `Bitte bestätige deine E-Mail-Adresse und wähle dein Passwort:\n${link}\n\nWenn du dich nicht registriert hast, kannst du diese E-Mail ignorieren.`,
  }),
  resetPassword: (link) => ({
    subject: "Wähle ein neues Passwort für Tribeo",
    text: `Hier kannst du ein neues Passwort wählen:\n${link}\n\nDer Link funktioniert einmal und eine Stunde lang. Wenn du das nicht wolltest, kannst du diese E-Mail ignorieren. Dein Passwort bleibt dann, wie es ist.`,
  }),
  loginExists: () => ({
    subject: "Du hast schon ein Tribeo-Login",
    text: "Jemand, wahrscheinlich du, wollte sich mit dieser Adresse registrieren. Sie hat schon ein Login, bitte melde dich einfach damit an. Wenn du das nicht warst, kannst du diese E-Mail ignorieren.",
  }),
  loginDeleted: (ground, statement, months) => ({
    subject: "Dein Tribeo-Login wurde gelöscht",
    text: `Wir haben dein Tribeo-Login gelöscht, mit allem, was dazugehört.

Grund: ${{
      criminal_conduct: "strafbares Verhalten", under_18: "Alter unter 18 Jahren", false_identity: "falsche Identität", explicit_photo: "ein sexuell explizites Foto",
    }[ground]}
${reasons(statement)}

Wir bewahren diese Begründung und deine E-Mail-Adresse ${months} Monate lang auf.`,
  }),
  photoRemoved: (statement, months) => ({
    subject: "Dein Foto auf Tribeo wurde entfernt",
    text: `Wir haben dein Foto von Tribeo entfernt. Dein Konto bleibt, wie es ist.
${reasons(statement)}

Du kannst jederzeit ein anderes Foto hinzufügen. Bis dahin sucht Tribeo keine neuen Matches für dich.

Wir bewahren diese Begründung und deine E-Mail-Adresse ${months} Monate lang auf.`,
  }),
  exportNotes: [
    "Diese Datei enthält, was Tribeo über dich als User gespeichert hat.",
    "Nicht enthalten ist, was andere Menschen betrifft: was andere in Chats geschrieben haben, Meldungen, die andere vielleicht über dich gemacht haben, und Blockierungen, die andere vielleicht gesetzt haben. Wenn du dazu etwas wissen möchtest, schreib an die Kontaktadresse in den Nutzungsbedingungen.",
    "Um ein Match zu finden, vergleicht Tribeo Menschen, die zum selben Event gehen. Die Datei nennt diese Vergleiche nur für deine Matches. Andere sind nicht enthalten, weil sie etwas über die andere Person verraten könnten. Tribeo löscht sie zusammen mit den Chats des Events. Bei den Vergleichen für deine Matches siehst du nur den Gesamtwert, nicht die zwei Werte, aus denen er entsteht.",
    "Namen anderer Menschen fehlen, auch wenn du jemanden getroffen, blockiert oder gemeldet hast. Stattdessen steht dort das Event.",
    "Damit die KI nicht zu viel kostet, zählt Tribeo bis zu 24 Stunden lang deine Suchen mit eigenen Worten und rechnet bis zu 30 Tage lang zusammen, was die KI für dich gekostet hat. Beides ist unter einem Kürzel gespeichert, das nur der Server deinem Konto zuordnen kann, und steht nicht in dieser Datei.",
    "Ein Veranstalter-Konto mit derselben E-Mail-Adresse ist nicht enthalten.",
  ],
  exportPhotoMissing: "Du hast ein Foto, aber es ließ sich gerade nicht lesen und fehlt deshalb hier. Bitte versuche es später noch einmal.",
  passwordPage: {
    choose: "Wähle ein Passwort (mindestens 8 Zeichen)",
    repeat: "Wiederhole es",
    notTheSame: "Die beiden Passwörter sind nicht gleich.",
    length: "Das Passwort muss 8 bis 200 Zeichen haben.",
  },
  confirmPage: {
    submit: "Meine E-Mail-Adresse bestätigen",
    done: "Deine E-Mail-Adresse ist bestätigt. Du kannst dich jetzt anmelden.",
    linkNotValid: "Dieser Link gilt nicht mehr. Bitte registriere dich noch einmal, dann bekommst du einen neuen.",
  },
  resetPage: {
    submit: "Mein neues Passwort speichern",
    done: "Dein neues Passwort ist gespeichert. Du kannst dich jetzt damit anmelden.",
    linkNotValid: "Dieser Link gilt nicht mehr. Bitte fordere einen neuen an.",
  },
};

const reasons = (statement: Statement) => `
Was passiert ist:
${statement.facts}

Gegen welche Regel es verstößt:
${statement.ruleBroken}

Das hat ein Mensch bei Tribeo entschieden, keine Maschine.

So kannst du widersprechen:
${statement.howToContest}`;
