/**
 * Branded transactional e-mail layout (pt-BR) with a plain-text alternative.
 * Inline styles and tables keep it readable in Gmail, Outlook and Apple Mail; the
 * action link is also printed as text for clients that block buttons.
 */
export type AccountEmailContent = {
  preheader: string;
  heading: string;
  paragraphs: string[];
  action?: { label: string; url: string };
  note?: string;
};

const BRAND = "#3655FF";

export function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function safeActionUrl(url: string): string {
  const parsed = new URL(url);
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") throw new Error("UNSAFE_MAIL_LINK");
  return parsed.href;
}

export function renderAccountEmail(content: AccountEmailContent): { html: string; text: string } {
  const action = content.action ? { label: content.action.label, url: safeActionUrl(content.action.url) } : null;
  const paragraphs = content.paragraphs.map(text => `<p style="margin:0 0 16px;font-size:16px;line-height:1.6;color:#334155;">${escapeHtml(text)}</p>`).join("");
  const button = action
    ? `<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:8px 0 24px;"><tr><td style="border-radius:10px;background:${BRAND};"><a href="${escapeHtml(action.url)}" style="display:inline-block;padding:14px 24px;font-size:16px;font-weight:600;line-height:1.2;color:#ffffff;text-decoration:none;border-radius:10px;">${escapeHtml(action.label)}</a></td></tr></table>
<p style="margin:0 0 8px;font-size:14px;line-height:1.6;color:#475569;">Se o botão não funcionar, copie e cole este endereço no navegador:</p>
<p style="margin:0 0 24px;font-size:14px;line-height:1.6;word-break:break-all;"><a href="${escapeHtml(action.url)}" style="color:${BRAND};">${escapeHtml(action.url)}</a></p>`
    : "";
  const note = content.note ? `<p style="margin:0;font-size:14px;line-height:1.6;color:#64748b;">${escapeHtml(content.note)}</p>` : "";
  const html = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light only">
<title>${escapeHtml(content.heading)}</title>
</head>
<body style="margin:0;padding:0;background:#f4f5fb;font-family:Geist,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(content.preheader)}</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#f4f5fb;">
<tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:560px;">
<tr><td style="padding:0 4px 16px;font-size:18px;font-weight:700;letter-spacing:-0.02em;color:#0f172a;"><span style="color:${BRAND};">●</span> EventMap</td></tr>
<tr><td style="background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;padding:32px 28px;">
<h1 style="margin:0 0 16px;font-size:24px;line-height:1.3;font-weight:700;letter-spacing:-0.02em;color:#0f172a;">${escapeHtml(content.heading)}</h1>
${paragraphs}${button}${note}
</td></tr>
<tr><td style="padding:16px 4px 0;font-size:12px;line-height:1.6;color:#64748b;">Mensagem automática do EventMap. Não responda a este e-mail.</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
  const text = [
    content.heading,
    "",
    ...content.paragraphs.flatMap(paragraph => [paragraph, ""]),
    ...(action ? [`${action.label}: ${action.url}`, ""] : []),
    ...(content.note ? [content.note, ""] : []),
    "Mensagem automática do EventMap. Não responda a este e-mail.",
  ].join("\n");
  return { html, text };
}

export type WeekendDigestEmailContent = {
  city: string;
  events: Array<{ name: string; when: string; place: string; url: string }>;
  moreUrl: string;
  unsubscribeUrl: string;
};

/** Weekly opt-in digest: name, date, place and link of each event, plus the one-click unsubscribe link in the footer. */
export function renderWeekendDigestEmail(content: WeekendDigestEmailContent): { subject: string; html: string; text: string } {
  const heading = `Seu fim de semana em ${content.city}`;
  const moreUrl = safeActionUrl(content.moreUrl);
  const unsubscribeUrl = safeActionUrl(content.unsubscribeUrl);
  const events = content.events.map(event => ({ ...event, url: safeActionUrl(event.url) }));
  const items = events.map(event => `<tr><td style="padding:0 0 20px;">
<a href="${escapeHtml(event.url)}" style="font-size:17px;font-weight:700;line-height:1.4;color:#0f172a;text-decoration:none;">${escapeHtml(event.name)}</a>
<p style="margin:4px 0 0;font-size:14px;line-height:1.6;color:#475569;">${escapeHtml(event.when)}</p>
<p style="margin:0;font-size:14px;line-height:1.6;color:#475569;">${escapeHtml(event.place)}</p>
<p style="margin:6px 0 0;font-size:14px;"><a href="${escapeHtml(event.url)}" style="color:${BRAND};">Ver evento</a></p>
</td></tr>`).join("");
  const html = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light only">
<title>${escapeHtml(heading)}</title>
</head>
<body style="margin:0;padding:0;background:#f4f5fb;font-family:Geist,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(events.map(event => event.name).join(", "))}</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#f4f5fb;">
<tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:560px;">
<tr><td style="padding:0 4px 16px;font-size:18px;font-weight:700;letter-spacing:-0.02em;color:#0f172a;"><span style="color:${BRAND};">●</span> EventMap</td></tr>
<tr><td style="background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;padding:32px 28px;">
<h1 style="margin:0 0 20px;font-size:24px;line-height:1.3;font-weight:700;letter-spacing:-0.02em;color:#0f172a;">${escapeHtml(heading)}</h1>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">${items}</table>
<p style="margin:4px 0 0;font-size:15px;"><a href="${escapeHtml(moreUrl)}" style="color:${BRAND};font-weight:600;">Ver mais eventos em ${escapeHtml(content.city)}</a></p>
</td></tr>
<tr><td style="padding:16px 4px 0;font-size:12px;line-height:1.6;color:#64748b;">Você recebe este resumo porque pediu os eventos do fim de semana no EventMap. <a href="${escapeHtml(unsubscribeUrl)}" style="color:#64748b;">Cancelar o resumo</a></td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
  const text = [
    heading,
    "",
    ...events.flatMap(event => [event.name, event.when, event.place, event.url, ""]),
    `Ver mais eventos em ${content.city}: ${moreUrl}`,
    "",
    "Você recebe este resumo porque pediu os eventos do fim de semana no EventMap.",
    `Cancelar o resumo: ${unsubscribeUrl}`,
  ].join("\n");
  return { subject: heading, html, text };
}

export type PostEventReportEmailContent = {
  eventName: string;
  /** Real totals only, each with the exact label of what it measures. Zero stays zero. */
  metrics: Array<{ label: string; value: string }>;
  notes: string[];
  reportUrl: string;
  nextEditionUrl: string;
};

/** Post-event summary for the organizer: totals only, never data about participants. */
export function renderPostEventReportEmail(content: PostEventReportEmailContent): { subject: string; html: string; text: string } {
  const subject = `Como foi ${content.eventName} no EventMap`;
  const heading = `Como foi ${content.eventName}`;
  const reportUrl = safeActionUrl(content.reportUrl);
  const nextEditionUrl = safeActionUrl(content.nextEditionUrl);
  const rows = content.metrics.map(metric => `<tr><td style="padding:10px 0;border-bottom:1px solid #e2e8f0;font-size:15px;line-height:1.5;color:#334155;">${escapeHtml(metric.label)}</td><td align="right" style="padding:10px 0 10px 16px;border-bottom:1px solid #e2e8f0;font-size:17px;font-weight:700;color:#0f172a;white-space:nowrap;">${escapeHtml(metric.value)}</td></tr>`).join("");
  const notes = content.notes.map(note => `<p style="margin:0 0 8px;font-size:13px;line-height:1.6;color:#64748b;">${escapeHtml(note)}</p>`).join("");
  const html = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light only">
<title>${escapeHtml(heading)}</title>
</head>
<body style="margin:0;padding:0;background:#f4f5fb;font-family:Geist,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(content.metrics.slice(0, 2).map(metric => `${metric.label}: ${metric.value}`).join(" · "))}</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#f4f5fb;">
<tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:560px;">
<tr><td style="padding:0 4px 16px;font-size:18px;font-weight:700;letter-spacing:-0.02em;color:#0f172a;"><span style="color:${BRAND};">●</span> EventMap</td></tr>
<tr><td style="background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;padding:32px 28px;">
<h1 style="margin:0 0 12px;font-size:24px;line-height:1.3;font-weight:700;letter-spacing:-0.02em;color:#0f172a;">${escapeHtml(heading)}</h1>
<p style="margin:0 0 16px;font-size:16px;line-height:1.6;color:#334155;">Estes são os números que o EventMap registrou para o seu evento.</p>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 16px;">${rows}</table>
${notes}
<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:16px 0 16px;"><tr><td style="border-radius:10px;background:${BRAND};"><a href="${escapeHtml(nextEditionUrl)}" style="display:inline-block;padding:14px 24px;font-size:16px;font-weight:600;line-height:1.2;color:#ffffff;text-decoration:none;border-radius:10px;">Publicar a próxima edição</a></td></tr></table>
<p style="margin:0 0 8px;font-size:15px;"><a href="${escapeHtml(reportUrl)}" style="color:${BRAND};font-weight:600;">Ver o relatório completo</a></p>
<p style="margin:0;font-size:13px;line-height:1.6;word-break:break-all;color:#64748b;">${escapeHtml(reportUrl)}</p>
</td></tr>
<tr><td style="padding:16px 4px 0;font-size:12px;line-height:1.6;color:#64748b;">Você recebe este resumo porque organizou este evento no EventMap. Mensagem automática, não responda a este e-mail.</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
  const text = [
    heading,
    "",
    "Estes são os números que o EventMap registrou para o seu evento.",
    "",
    ...content.metrics.map(metric => `${metric.label}: ${metric.value}`),
    "",
    ...content.notes,
    "",
    `Publicar a próxima edição: ${nextEditionUrl}`,
    `Ver o relatório completo: ${reportUrl}`,
    "",
    "Você recebe este resumo porque organizou este evento no EventMap. Mensagem automática, não responda a este e-mail.",
  ].join("\n");
  return { subject, html, text };
}
