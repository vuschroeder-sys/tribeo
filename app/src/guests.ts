import { GUEST_KINDS, type Guest, type GuestKind } from "./data/api";
import { listed, t } from "./i18n";

export const guestName = (kind: GuestKind) => t(`guest.name.${kind}`);
export const ageBandText = (band: string) => band.replace("-", "–");

/** "with 1 child and 2 friends". Empty without Guests. */
export function withGuests(guests: { kind: GuestKind }[]): string {
  const parts = GUEST_KINDS.flatMap((kind) => {
    const count = guests.filter((guest) => guest.kind === kind).length;
    return count ? [t(`guest.count.${kind}`, { count })] : [];
  });
  return parts.length ? t("guest.with", { guests: listed(parts) }) : "";
}

export const sameGuests = (a: Guest[], b: Guest[]) => JSON.stringify(a) === JSON.stringify(b);
