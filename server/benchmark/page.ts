// What the pages share: escaping and one plain style.
export const esc = (value: unknown) =>
  String(value).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export const page = (title: string, body: string) => `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<title>${esc(title)}</title><style>
body { font: 16px/1.5 system-ui, sans-serif; color: #1d1d1f; background: #fff; max-width: 1040px; margin: 0 auto; padding: 24px 16px 120px }
h1 { font-size: 26px } h2 { font-size: 20px; margin-top: 44px } h3 { font-size: 17px; margin: 28px 0 6px }
table { border-collapse: collapse; width: 100%; margin: 12px 0 } td, th { text-align: left; vertical-align: top; padding: 7px 10px; border-bottom: 1px solid #ddd }
th { font-weight: 600; background: #f6f6f7 } td.n, th.n { text-align: right; white-space: nowrap }
ul { margin: 0; padding-left: 18px } .quiet { color: #66666b } .small { font-size: 14px }
.found { color: #11692f } .missed { color: #8a5300 } .wrong { color: #b3201f }
.wide { overflow-x: auto } .banner { background: #fff1cc; padding: 12px 16px; border-radius: 8px }
summary { cursor: pointer }
</style></head><body>
${body}
</body></html>
`;
