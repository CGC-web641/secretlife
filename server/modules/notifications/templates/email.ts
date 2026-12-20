import "server-only";
import { InternalError } from "@/server/lib/errors";

// Email building blocks (ADR 0018: plain TypeScript templates, no React Email). Every template is a
// list of blocks, and both the HTML and the plain-text version are rendered from that same list,
// so a text version always exists and every dynamic value goes through one escaping function.

export interface RenderedEmail {
  readonly subject: string;
  readonly html: string;
  readonly text: string;
}

export type Block =
  | { readonly kind: "heading"; readonly text: string }
  | { readonly kind: "p"; readonly text: string }
  | { readonly kind: "button"; readonly label: string; readonly href: string }
  | { readonly kind: "rows"; readonly rows: readonly (readonly [string, string])[] }
  | { readonly kind: "list"; readonly items: readonly string[] }
  | { readonly kind: "note"; readonly text: string }
  /** A decorative picture from the public bucket (campaigns). The text must say everything without it. */
  | { readonly kind: "image"; readonly src: string };

const BRAND = { ink: "#1f1a17", blush: "#E8505B", cream: "#faf6f1", muted: "#5c5552" } as const;
export const SUBJECT_MAX = 70;

/** HTML-escapes text for element content and double-quoted attributes. */
export function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** One line, at most 70 characters: CR, LF and other control characters can't inject headers. */
export function cleanSubject(subject: string): string {
  const visible = Array.from(subject, (ch) => { const code = ch.charCodeAt(0); return code < 32 || code === 127 ? " " : ch; }).join("");
  const flat = visible.replace(/\s{2,}/g, " ").trim();
  return flat.length <= SUBJECT_MAX ? flat : `${flat.slice(0, SUBJECT_MAX - 1).trimEnd()}…`;
}

/** Links in emails are absolute https URLs (http only for a local development server). */
export function checkedHref(href: string): string {
  if (/^https:\/\/[^\s"'<>]+$/.test(href) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/[^\s"'<>]*)?$/.test(href)) return href;
  throw new InternalError("Email links must be absolute https URLs");
}

const FONT = "font-family:Arial,Helvetica,sans-serif";
const P = `${FONT};font-size:15px;line-height:1.6;color:${BRAND.ink};margin:0 0 16px`;

function blockHtml(block: Block): string {
  switch (block.kind) {
    case "heading": return `<h1 style="${FONT};font-size:22px;font-weight:normal;color:${BRAND.ink};margin:0 0 16px">${escapeHtml(block.text)}</h1>`;
    case "p": return `<p style="${P}">${escapeHtml(block.text).replace(/\n/g, "<br>")}</p>`;
    case "note": return `<p style="${FONT};font-size:13px;line-height:1.5;color:${BRAND.muted};margin:0 0 16px">${escapeHtml(block.text)}</p>`;
    case "button": return `<p style="margin:8px 0 24px"><a href="${escapeHtml(checkedHref(block.href))}" style="${FONT};display:inline-block;background:${BRAND.ink};color:#ffffff;text-decoration:none;font-size:13px;letter-spacing:2px;text-transform:uppercase;padding:14px 28px">${escapeHtml(block.label)}</a></p>`;
    case "rows": return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px">${block.rows.map(([label, value]) => `<tr><td style="${FONT};font-size:14px;color:${BRAND.muted};padding:4px 0">${escapeHtml(label)}</td><td align="right" style="${FONT};font-size:14px;color:${BRAND.ink};padding:4px 0">${escapeHtml(value)}</td></tr>`).join("")}</table>`;
    case "list": return `<ul style="${P};padding-left:20px">${block.items.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`;
    case "image": return `<p style="margin:0 0 24px"><img src="${escapeHtml(checkedHref(block.src))}" alt="" width="536" style="display:block;width:100%;height:auto;border:0"></p>`;
    default: return assertBlock(block);
  }
}

function blockText(block: Block): string {
  switch (block.kind) {
    case "heading": return block.text.toUpperCase();
    case "p": case "note": return block.text;
    case "button": return `${block.label}: ${checkedHref(block.href)}`;
    case "rows": return block.rows.map(([label, value]) => `${label}: ${value}`).join("\n");
    case "list": return block.items.map((item) => `- ${item}`).join("\n");
    case "image": return "";
    default: return assertBlock(block);
  }
}

function assertBlock(block: never): never {
  throw new InternalError(`Unknown email block ${JSON.stringify(block)}`);
}

/** The brand frame: wordmark with the pink heart, a 600 px column, and a footer. */
function frame(body: string, footerHtml: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Secret Life</title></head>`
    + `<body style="margin:0;padding:0;background:${BRAND.cream}"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${BRAND.cream}"><tr><td align="center" style="padding:24px 12px">`
    + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff">`
    + `<tr><td align="center" style="padding:28px 24px 8px;${FONT};font-size:18px;letter-spacing:6px;color:${BRAND.ink}">SECRET LIFE <span style="color:${BRAND.blush}">&#9829;</span></td></tr>`
    + `<tr><td style="padding:24px 32px 8px">${body}</td></tr>`
    + `<tr><td style="padding:16px 32px 28px;border-top:1px solid #eee;${FONT};font-size:12px;line-height:1.5;color:${BRAND.muted}">${footerHtml}</td></tr>`
    + `</table></td></tr></table></body></html>`;
}

const FOOTER = "Secret Life · Personalised photo frames, made in Sri Lanka. Reply to this email if you need help.";

/** Renders blocks into the branded HTML email and its plain-text twin. Marketing emails pass `unsubscribeUrl`. */
export function renderEmail(subject: string, blocks: readonly Block[], footer: string = FOOTER, unsubscribeUrl?: string): RenderedEmail {
  const unsubscribe = unsubscribeUrl ? checkedHref(unsubscribeUrl) : null;
  const link = unsubscribe ? `<br><a href="${escapeHtml(unsubscribe)}" style="color:${BRAND.muted}">Unsubscribe</a>` : "";
  return {
    subject: cleanSubject(subject),
    html: frame(blocks.map(blockHtml).join(""), `${escapeHtml(footer)}${link}`),
    text: `${[...blocks.map(blockText), footer, unsubscribe ? `Unsubscribe: ${unsubscribe}` : ""].filter((part) => part !== "").join("\n\n")}\n`,
  };
}
