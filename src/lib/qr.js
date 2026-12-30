/**
 * Pure QR code SVG path & standalone markup helpers backed by `uqr`.
 *
 * Dependency-light and safe to run identically during SvelteKit SSR and in the browser.
 */

import { encode } from 'uqr';

const DEFAULT_ECC = 'M';
const DEFAULT_BORDER = 4;
const DEFAULT_FG = '#11131f';
const DEFAULT_BG = '#ffffff';

function escapeXml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

/**
 * Encode text into a QR matrix and return merged horizontal SVG path geometry
 * suitable for crisp `<svg>` rendering.
 *
 * @param {string} value
 * @param {{ ecc?: 'L' | 'M' | 'Q' | 'H', border?: number }} [options]
 * @returns {{ value: string, size: number, version: number, ecc: 'L' | 'M' | 'Q' | 'H', border: number, pathData: string } | null}
 */
export function buildQrSvgData(value, options = {}) {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (!text) return null;

  const ecc = options.ecc ?? DEFAULT_ECC;
  const border =
    Number.isInteger(options.border) && options.border >= 0 ? options.border : DEFAULT_BORDER;

  const qr = encode(text, { ecc, border });
  const parts = [];

  for (let y = 0; y < qr.size; y += 1) {
    const row = qr.data[y];
    if (!row) continue;
    let x = 0;
    while (x < qr.size) {
      if (!row[x]) {
        x += 1;
        continue;
      }
      const start = x;
      while (x < qr.size && row[x]) {
        x += 1;
      }
      const run = x - start;
      parts.push(`M${start},${y}h${run}v1h-${run}z`);
    }
  }

  return {
    value: text,
    size: qr.size,
    version: qr.version,
    ecc,
    border,
    pathData: parts.join('')
  };
}

/**
 * Build a standalone high-contrast SVG document string for downloading or embedding.
 *
 * @param {string} value
 * @param {{ ecc?: 'L' | 'M' | 'Q' | 'H', border?: number, size?: number, fg?: string, bg?: string }} [options]
 * @returns {string | null}
 */
export function buildQrSvgMarkup(value, options = {}) {
  const qr = buildQrSvgData(value, options);
  if (!qr) return null;

  const pixelSize =
    Number.isFinite(Number(options.size)) && Number(options.size) > 0
      ? Math.round(Number(options.size))
      : 512;
  const fg = options.fg ?? DEFAULT_FG;
  const bg = options.bg ?? DEFAULT_BG;
  const safeTitle = escapeXml(`QR code for ${qr.value}`);

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${qr.size} ${qr.size}" width="${pixelSize}" height="${pixelSize}" shape-rendering="crispEdges" role="img" aria-label="${safeTitle}">`,
    `  <title>${safeTitle}</title>`,
    `  <rect width="${qr.size}" height="${qr.size}" fill="${escapeXml(bg)}" />`,
    `  <path d="${qr.pathData}" fill="${escapeXml(fg)}" />`,
    `</svg>`
  ].join('\n');
}
