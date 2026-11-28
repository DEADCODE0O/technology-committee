import type { DocGalleryImage } from "./types";

// ═══════════════════════════════════════════════════════════════
//  أدوات تنسيق النصوص الغنية وأبعاد صفحات الصور للـ PDF
// ═══════════════════════════════════════════════════════════════

export function escapeHtml(v: string): string {
  return (v || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function hlValue(value: string): string {
  const v = (value || "").trim();
  if (!v) return "";
  return `<span class="hlv">${escapeHtml(v)}</span>`;
}

export function migrateHighlightHtml(html: string): string {
  if (!html) return html;
  return html.replace(
    /<span\s+style\s*=\s*"[^"]*?(?:#f5ead0|rgb\(\s*245\s*,\s*234\s*,\s*208\s*\)|#c9a24b|rgb\(\s*201\s*,\s*162\s*,\s*75\s*\))[^"]*"\s*>/gi,
    '<span class="hlv">'
  );
}

const FONT_SIZE_KEYWORD_PT: Record<string, string> = {
  "xx-small": "9pt",
  "x-small": "10pt",
  "small": "11pt",
  "medium": "11pt",
  "large": "14pt",
  "x-large": "18pt",
  "xx-large": "24pt",
  "xxx-large": "32pt",
  "-webkit-xx-small": "9pt",
  "-webkit-x-small": "10pt",
  "-webkit-small": "11pt",
  "-webkit-medium": "11pt",
  "-webkit-large": "14pt",
  "-webkit-x-large": "18pt",
  "-webkit-xx-large": "24pt",
  "-webkit-xxx-large": "32pt",
  "larger": "13pt",
  "smaller": "9.5pt",
};

function normalizeFontSize(value: string): string {
  const key = value.trim().toLowerCase().replace(/\s+/g, "");
  if (FONT_SIZE_KEYWORD_PT[key]) return FONT_SIZE_KEYWORD_PT[key];
  return value.trim();
}

export function sanitizeRichHtml(html: string): string {
  if (!html) return "";
  let result = html;

  // إزالة أي وسوم script/iframe/event handlers احترازيًا
  result = result
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, "")
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*')/gi, "");

  result = result
    .replace(/var\(\s*--font-cairo\s*\)/gi, '"Cairo", "Cairo Fallback"')
    .replace(/var\(\s*--font-amiri\s*\)/gi, '"Amiri", "Amiri Fallback"');

  result = result.replace(/\bstyle\s*=\s*"([^"]*)"/gi, (_match, styleVal: string) => {
    const s = styleVal.replace(
      /(font-size\s*:\s*)([^;"]+)/gi,
      (_m: string, prefix: string, val: string) => `${prefix}${normalizeFontSize(val)}`
    );
    return `style="${s}"`;
  });

  const sizeMap: Record<string, string> = {
    "1": "9pt",
    "2": "10pt",
    "3": "11pt",
    "4": "14pt",
    "5": "18pt",
    "6": "24pt",
    "7": "32pt",
  };

  result = result.replace(
    /<font\s+size=["']?(\d)["']?>([\s\S]*?)<\/font>/gi,
    (_m, size, content) => `<span style="font-size: ${sizeMap[String(size)] || "11pt"};">${content}</span>`
  );
  result = result.replace(
    /<font\s+color=["']([^"']+)["']>([\s\S]*?)<\/font>/gi,
    (_m, color, content) => `<span style="color: ${color};">${content}</span>`
  );
  result = result.replace(
    /<font\s+face=["']([^"']+)["']>([\s\S]*?)<\/font>/gi,
    (_m, face, content) => `<span style="font-family: ${face};">${content}</span>`
  );
  result = result.replace(/<font[^>]*><\/font>/gi, "");

  // إزالة letter-spacing لضمان عدم تقطع الحروف العربية في html2canvas-pro
  result = result.replace(/\s*letter-spacing\s*:\s*[^;"'>]*;?/gi, "");
  result = result.replace(/;\s*;/g, ";").replace(/style\s*=\s*"\s*;+\s*"/gi, 'style=""');
  result = migrateHighlightHtml(result);
  return result;
}

// ─── حساب أبعاد صفحات الصور بدقة المليمتر ──────────────────

export interface ImageDims {
  w: number;
  h: number;
}

export const IMAGE_PAGE_PADDING_MM = 16;

const FOOTER_RESERVE = 14;
const CHROME = 10.5;
const CAPTION_RESERVE = 9;

const CONTENT_H_PORTRAIT = 297 - 2 * IMAGE_PAGE_PADDING_MM;
const CONTENT_H_LANDSCAPE = 210 - 2 * IMAGE_PAGE_PADDING_MM;

const MAX_W_PORTRAIT = 210 - 2 * IMAGE_PAGE_PADDING_MM - CHROME;
const MAX_W_LANDSCAPE = 297 - 2 * IMAGE_PAGE_PADDING_MM - CHROME;

export function effectiveOrientation(
  img: Pick<DocGalleryImage, "orientation" | "autoOriented">,
  dims?: ImageDims
): "portrait" | "landscape" {
  if (img.autoOriented || !dims || dims.w <= 0 || dims.h <= 0) {
    return img.orientation;
  }
  return dims.w >= dims.h ? "landscape" : "portrait";
}

export function computeImageMm(
  dims: ImageDims,
  isLandscape: boolean,
  hasCaption: boolean,
  controlsReserveMm = 0
): { widthMm: number; heightMm: number } {
  const maxW = isLandscape ? MAX_W_LANDSCAPE : MAX_W_PORTRAIT;
  const maxH =
    (isLandscape ? CONTENT_H_LANDSCAPE : CONTENT_H_PORTRAIT) -
    FOOTER_RESERVE -
    CHROME -
    (hasCaption ? CAPTION_RESERVE : 0) -
    controlsReserveMm;

  const ar = dims.w / dims.h;
  if (ar >= maxW / maxH) {
    return { widthMm: maxW, heightMm: maxW / ar };
  }
  return { widthMm: maxH * ar, heightMm: maxH };
}
