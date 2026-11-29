// src/ui/icons.js
// Ikon antarmuka sebagai SVG inline (vektor). Tidak memakai emoji atau
// gambar eksternal, sesuai aturan repo.
//
// Setiap ikon = string <svg> dengan viewBox 0 0 24 24 dan warna "currentColor",
// sehingga bisa diwarnai lewat CSS.

const wrap = (body, extra = "") =>
  `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" ` +
  `stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" ${extra}>${body}</svg>`;

export const ICONS = {
  clock: wrap(
    `<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3.2 2"/>`,
  ),
  coin: wrap(
    `<circle cx="12" cy="12" r="8.5"/><path d="M14.5 9.2c-.6-.8-1.5-1.2-2.6-1.2-1.6 0-2.6.8-2.6 2 0 2.9 5.4 1.1 5.4 3.9 0 1.3-1.1 2.1-2.8 2.1-1.2 0-2.2-.4-2.9-1.3"/><path d="M12 6v12"/>`,
  ),
  people: wrap(
    `<circle cx="9" cy="8" r="3.1"/><path d="M3.4 19.2c.5-3 2.8-4.8 5.6-4.8s5.1 1.8 5.6 4.8"/>` +
      `<circle cx="17" cy="9.4" r="2.3"/><path d="M16.2 14.2c2.3.1 4 1.7 4.4 4.2"/>`,
  ),
  hand: wrap(
    `<path d="M8 12.5V6.7a1.4 1.4 0 0 1 2.8 0v4.6"/>` +
      `<path d="M10.8 11.3V5.4a1.4 1.4 0 0 1 2.8 0v5.9"/>` +
      `<path d="M13.6 11.5V6.9a1.4 1.4 0 0 1 2.8 0v6.4"/>` +
      `<path d="M16.4 13.3v-1.6a1.4 1.4 0 0 1 2.8 0v4.1c0 3.1-2.2 5.2-5.3 5.2h-1.3c-1.7 0-3-.7-4.1-2l-3-3.7a1.5 1.5 0 0 1 2.3-1.9L8 15"/>`,
  ),
  info: wrap(
    `<circle cx="12" cy="12" r="8.5"/><path d="M12 10.7v5.1"/><circle cx="12" cy="7.9" r="0.9" fill="currentColor" stroke="none"/>`,
  ),
  grid: wrap(
    `<path d="M12 3.6 20.4 8 12 12.4 3.6 8Z"/><path d="M3.6 12 12 16.4 20.4 12"/><path d="M3.6 16 12 20.4 20.4 16"/>`,
  ),
  zoomIn: wrap(`<circle cx="10.8" cy="10.8" r="6.3"/><path d="M15.4 15.4 20 20"/><path d="M10.8 8.2v5.2M8.2 10.8h5.2"/>`),
  zoomOut: wrap(`<circle cx="10.8" cy="10.8" r="6.3"/><path d="M15.4 15.4 20 20"/><path d="M8.2 10.8h5.2"/>`),
  home: wrap(`<path d="M4 10.8 12 4l8 6.8"/><path d="M6.2 10v9.2h11.6V10"/><path d="M10 19.2v-4.6h4v4.6"/>`),
  dice: wrap(
    `<rect x="4" y="4" width="16" height="16" rx="3.4"/><circle cx="8.6" cy="8.6" r="1.05" fill="currentColor" stroke="none"/><circle cx="15.4" cy="15.4" r="1.05" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.05" fill="currentColor" stroke="none"/>`,
  ),
  help: wrap(
    `<circle cx="12" cy="12" r="8.5"/><path d="M9.6 9.4a2.5 2.5 0 1 1 3.6 2.3c-.8.4-1.2 1-1.2 1.9"/><circle cx="12" cy="16.6" r="0.9" fill="currentColor" stroke="none"/>`,
  ),
  pause: wrap(`<path d="M9.2 6.4v11.2M14.8 6.4v11.2"/>`),
  play: wrap(`<path d="M8.6 6.2 18 12 8.6 17.8Z" fill="currentColor" stroke="none"/>`),
  speed: wrap(`<path d="M4.6 16.8a8.4 8.4 0 1 1 14.8 0"/><path d="m12 12 3.6-3.2"/><circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none"/>`),
  compass: wrap(
    `<circle cx="12" cy="12" r="8.5"/><path d="m15.3 8.7-2 4.6-4.6 2 2-4.6Z" fill="currentColor" stroke="none"/>`,
  ),
  map: wrap(`<path d="M3.4 6.6 9 4.4l6 2.2 5.6-2.2v13l-5.6 2.2-6-2.2-5.6 2.2Z"/><path d="M9 4.4v13M15 6.6v13"/>`),
  close: wrap(`<path d="m7 7 10 10M17 7 7 17"/>`),
  tree: wrap(`<path d="M12 4.2 7.6 11h2.8L6.8 16.4h10.4L13.6 11h2.8Z"/><path d="M12 16.4V20"/><path d="M9.6 20h4.8"/>`),
  water: wrap(`<path d="M4 9.2c2-2 4-2 6 0s4 2 6 0 2.6-1.4 4-.6"/><path d="M4 14c2-2 4-2 6 0s4 2 6 0 2.6-1.4 4-.6"/><path d="M4 18.6c2-2 4-2 6 0s4 2 6 0 2.6-1.4 4-.6"/>`),
  sun: wrap(
    `<circle cx="12" cy="12" r="4"/><path d="M12 3.2v2M12 18.8v2M3.2 12h2M18.8 12h2M5.8 5.8l1.4 1.4M16.8 16.8l1.4 1.4M18.2 5.8l-1.4 1.4M7.2 16.8l-1.4 1.4"/>`,
  ),
  maximize: wrap(
    `<path d="M4 9V5.5A1.5 1.5 0 0 1 5.5 4H9M15 4h3.5A1.5 1.5 0 0 1 20 5.5V9M20 15v3.5a1.5 1.5 0 0 1-1.5 1.5H15M9 20H5.5A1.5 1.5 0 0 1 4 18.5V15"/>`,
  ),
  rotatePhone: wrap(
    `<rect x="6" y="3.5" width="9" height="15" rx="1.8"/><path d="M9.5 15.8h2"/><path d="M18.5 8.5a6.5 6.5 0 0 1-1.8 9.2"/><path d="m16.2 15.4.2 2.5 2.4-.5"/>`,
  ),
};

/** Kembalikan SVG ikon; kalau tidak ada, ikon info. */
export function icon(name) {
  return ICONS[name] || ICONS.info;
}
