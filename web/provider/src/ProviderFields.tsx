import type { ProviderDetails } from "./data/api.ts";
import { type Message, message, t } from "./i18n.ts";
import { TextField } from "./ui.tsx";

export type ProviderDraft = { [F in keyof ProviderDetails]: string };
export type ProviderProblems = { [F in keyof ProviderDraft]?: Message };

export const providerDraftOf = (details?: ProviderDetails, email = ""): ProviderDraft => ({
  name: details?.name ?? "", address: details?.address ?? "", category: details?.category ?? "",
  contactEmail: details?.contactEmail ?? email, contactPhone: details?.contactPhone ?? "", website: details?.website ?? "",
});

export const isEmail = (text: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text.trim());
/** People rarely type the "https://". */
const websiteOf = (text: string) => (!text.trim() ? null : /^https?:\/\//i.test(text.trim()) ? text.trim() : `https://${text.trim()}`);

export function checkProvider(draft: ProviderDraft): ProviderProblems {
  const problems: ProviderProblems = {};
  if (!draft.name.trim()) problems.name = message("problem.providerName");
  if (!draft.category.trim()) problems.category = message("problem.providerCategory");
  if (!draft.address.trim()) problems.address = message("problem.address");
  if (!isEmail(draft.contactEmail)) problems.contactEmail = message("problem.email");
  const website = websiteOf(draft.website);
  if (website && !(URL.canParse(website) && new URL(website).hostname.includes("."))) problems.website = message("problem.website");
  return problems;
}

export const toProviderDetails = (draft: ProviderDraft): ProviderDetails => ({
  name: draft.name.trim(), address: draft.address.trim(), category: draft.category.trim(), contactEmail: draft.contactEmail.trim(),
  contactPhone: draft.contactPhone.trim() || null, website: websiteOf(draft.website),
});

export function ProviderFields({ draft, problems, change }: { draft: ProviderDraft; problems: ProviderProblems; change: (changes: Partial<ProviderDraft>) => void }) {
  return (
    <>
      <TextField label={t("provider.name")} hint={t("provider.nameHint")} autoComplete="organization" problem={problems.name} value={draft.name} onText={(name) => change({ name })} />
      <TextField label={t("provider.category")} hint={t("provider.categoryHint")} problem={problems.category} value={draft.category} onText={(category) => change({ category })} />
      <TextField label={t("provider.address")} hint={t("provider.addressHint")} autoComplete="street-address" problem={problems.address} value={draft.address} onText={(address) => change({ address })} />
      <TextField label={t("provider.contactEmail")} type="email" autoComplete="email" problem={problems.contactEmail} value={draft.contactEmail} onText={(contactEmail) => change({ contactEmail })} />
      <TextField label={t("provider.phone")} type="tel" optional autoComplete="tel" value={draft.contactPhone} onText={(contactPhone) => change({ contactPhone })} />
      <TextField label={t("provider.website")} type="url" optional autoComplete="url" problem={problems.website} value={draft.website} onText={(website) => change({ website })} />
    </>
  );
}
