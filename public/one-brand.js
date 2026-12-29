// Shared OneProfileID / OnePass inline brand treatment across Flow's landing page and Settings › Plan.
// Matches the canonical OneProfileID mark (oneprofileid-ui.js tokens.js) and GeneaRoute's BrandText:
// - The rounded-square "1" mark sits inline before OnePass and OneProfileID display names.
// - ™ appears on prominent OneProfileID spots and is hidden from assistive technology (aria-hidden="true")
//   so accessible names stay "OneProfileID".

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const ONE_MARK_SVG = '<svg viewBox="0 0 40 40" fill="none" aria-hidden="true" focusable="false"><rect x="1" y="1" width="38" height="38" rx="10" stroke="currentColor" stroke-width="2"/><path d="M15 15l6-4v19m-7 0h14" stroke="currentColor" stroke-width="3"/></svg>';
export const ONE_MENU_ICON = '<svg class="i" width="16" height="16" viewBox="0 0 40 40" fill="none" aria-hidden="true" focusable="false"><rect x="1" y="1" width="38" height="38" rx="10" stroke="currentColor" stroke-width="2.6"/><path d="M15 15l6-4v19m-7 0h14" stroke="currentColor" stroke-width="3.4"/></svg>';
export const TRADEMARK_HTML = '<span class="opid-tm" aria-hidden="true">™</span>';

export function brandHtml(text, { tm = false } = {}) {
  let tmUsed = false;
  return String(text ?? '').split(/(\b(?:OnePass|OneProfileID)\b)/g).map(part => {
    if (part === 'OnePass') {
      return `<span class="brand-with-one-mark">${ONE_MARK_SVG}OnePass</span>`;
    }
    if (part === 'OneProfileID') {
      const showTm = tm && !tmUsed;
      if (showTm) tmUsed = true;
      return `<span class="brand-with-one-mark">${ONE_MARK_SVG}OneProfileID${showTm ? TRADEMARK_HTML : ''}</span>`;
    }
    return esc(part);
  }).join('');
}
