import type { ProviderDetails } from "./data/api.ts";
import { TextField } from "./ui.tsx";

export type ProviderDraft = { [F in keyof ProviderDetails]: string };
export type ProviderProblems = Partial<ProviderDraft>;

export const providerDraftOf = (details?: ProviderDetails, email = ""): ProviderDraft => ({
  name: details?.name ?? "", address: details?.address ?? "", category: details?.category ?? "",
  contactEmail: details?.contactEmail ?? email, contactPhone: details?.contactPhone ?? "", website: details?.website ?? "",
});

export const isEmail = (text: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text.trim());
/** People rarely type the "https://". */
const websiteOf = (text: string) => (!text.trim() ? null : /^https?:\/\//i.test(text.trim()) ? text.trim() : `https://${text.trim()}`);

export function checkProvider(draft: ProviderDraft): ProviderProblems {
  const problems: ProviderProblems = {};
  if (!draft.name.trim()) problems.name = "Enter the name people know you by.";
  if (!draft.category.trim()) problems.category = "Say what you are, for example “Café”.";
  if (!draft.address.trim()) problems.address = "Enter street, number and town.";
  if (!isEmail(draft.contactEmail)) problems.contactEmail = "Enter an email address such as name@example.com.";
  const website = websiteOf(draft.website);
  if (website && !(URL.canParse(website) && new URL(website).hostname.includes("."))) problems.website = "Enter an address such as www.example.com.";
  return problems;
}

export const toProviderDetails = (draft: ProviderDraft): ProviderDetails => ({
  name: draft.name.trim(), address: draft.address.trim(), category: draft.category.trim(), contactEmail: draft.contactEmail.trim(),
  contactPhone: draft.contactPhone.trim() || null, website: websiteOf(draft.website),
});

export function ProviderFields({ draft, problems, change }: { draft: ProviderDraft; problems: ProviderProblems; change: (changes: Partial<ProviderDraft>) => void }) {
  return (
    <>
      <TextField label="Name" hint="Shown on all your Events" autoComplete="organization" problem={problems.name} value={draft.name} onText={(name) => change({ name })} />
      <TextField label="What are you?" hint="For example Café, Buchladen or Sportverein" problem={problems.category} value={draft.category} onText={(category) => change({ category })} />
      <TextField label="Address" hint="Suggested as the place of new Events" autoComplete="street-address" problem={problems.address} value={draft.address} onText={(address) => change({ address })} />
      <TextField label="Contact email" type="email" autoComplete="email" problem={problems.contactEmail} value={draft.contactEmail} onText={(contactEmail) => change({ contactEmail })} />
      <TextField label="Phone" type="tel" optional autoComplete="tel" value={draft.contactPhone} onText={(contactPhone) => change({ contactPhone })} />
      <TextField label="Website" type="url" optional autoComplete="url" problem={problems.website} value={draft.website} onText={(website) => change({ website })} />
    </>
  );
}
