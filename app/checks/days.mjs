/** A day so many days from today in Berlin, as the browser of a flow shows it. */
export const dayAs = (daysAhead, language, look) => {
  const date = new Date(`${new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(new Date())}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + daysAhead);
  return date.toLocaleDateString(language, { timeZone: "UTC", ...look });
};
/** "Tue 12 Jan", as on the dates of an Event. */
export const chip = (daysAhead) => dayAs(daysAhead, "en-GB", { weekday: "short", day: "numeric", month: "short" });
