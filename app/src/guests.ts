import type { Guest, GuestKind } from "./data/api";

export const guestName: Record<GuestKind, string> = { child: "Child", partner: "Partner", friend: "Friend", other: "Other" };
export const ageBandText = (band: string) => band.replace("-", "–");

const plural: Record<GuestKind, [one: string, many: string]> = {
  child: ["child", "children"], partner: ["partner", "partners"], friend: ["friend", "friends"], other: ["other Guest", "other Guests"],
};

/** "with 1 child and 2 friends". Empty without Guests. */
export function withGuests(guests: { kind: GuestKind }[]): string {
  const parts = (Object.keys(plural) as GuestKind[]).flatMap((kind) => {
    const count = guests.filter((guest) => guest.kind === kind).length;
    return count ? [`${count} ${plural[kind][count === 1 ? 0 : 1]}`] : [];
  });
  if (!parts.length) return "";
  return `with ${parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts[0]}`;
}

export const sameGuests = (a: Guest[], b: Guest[]) => JSON.stringify(a) === JSON.stringify(b);
