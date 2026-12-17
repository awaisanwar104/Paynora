// Plain, readable emails: a text version and a simple HTML version of the same words.
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function render(o: { heading: string; paragraphs: string[]; button?: { label: string; url: string }; footer?: string }) {
  const text = [o.heading, "", ...o.paragraphs.flatMap((p) => [p, ""]), ...(o.button ? [`${o.button.label}: ${o.button.url}`, ""] : []), ...(o.footer ? [o.footer] : [])].join("\n").trim();
  const html = `<!doctype html><html><body style="margin:0;background:#F5F6FA;font-family:Inter,Segoe UI,Arial,sans-serif;color:#141826">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border-radius:12px;border:1px solid #E5E7EB">
<tr><td style="padding:32px">
<h1 style="margin:0 0 16px;font-size:22px;line-height:30px">${esc(o.heading)}</h1>
${o.paragraphs.map((p) => `<p style="margin:0 0 14px;font-size:15px;line-height:24px">${esc(p)}</p>`).join("\n")}
${o.button ? `<p style="margin:24px 0"><a href="${esc(o.button.url)}" style="display:inline-block;background:#3B3FD8;color:#fff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:8px">${esc(o.button.label)}</a></p><p style="margin:0;font-size:13px;color:#5B6271;word-break:break-all">${esc(o.button.url)}</p>` : ""}
</td></tr></table>
${o.footer ? `<p style="font-size:12px;color:#5B6271;margin:16px 0 0">${esc(o.footer)}</p>` : ""}
</td></tr></table></body></html>`;
  return { text, html };
}
