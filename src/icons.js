// Monoline symbols share a 24-unit grid.
const symbols = {
  pilot:
    '<path d="M5 20v-1a7 5 0 0 1 14 0v1M6.5 9V8a5.5 5.5 0 0 1 11 0v1l-2.8 3H9.3zM6.6 7h3.2l1.2 2h2l1.2-2h3.2M12 15v5m-6-4-4-2m16 2 4-2"/>',
  beacon:
    '<path d="M5 20h14M7 17v-6a5 5 0 0 1 10 0v6H7zM3 9H1m22 0h-2M5.5 4.5l-2-2m15 2 2-2M12 2V1m0 9v4m-2-2h4"/>',
  medal: '<path d="m3 3 9 5 9-5v5l-9 5-9-5zM3 13l9 5 9-5v3l-9 5-9-5z"/>',
  cloud:
    '<path d="M7 19H6a5 5 0 0 1-.6-9.96 7 7 0 0 1 13.41-.57A5.5 5.5 0 0 1 19 19h-2M12 21V11m-4 4 4-4 4 4"/>',
  down: '<path d="m5 9 7 7 7-7"/>',
  pencil: '<path d="m17 3 4 4-13 13-5 1 1-5zM14 6l4 4"/>',
  yard: '<path d="M2 19h20M4 16V7l3-4h10l3 4v9M4 8h4m8 0h4M9 13l3-7 3 7v3l-3-1-3 1zM6 22v-3m12 3v-3"/>',
  paint: '<path d="M3 3h14v7H3zM17 6h4v7H11v3M9 16h4v6H9z"/>',
  trash: '<path d="M3 6h18M9 3h6M6 6l1 15h10l1-15M10 10v7m4-7v7"/>',
  cube: '<path d="M12 2 22 7v10l-10 5-10-5V7zM2 7l10 5 10-5M12 12v10m-5-8 10-5"/>',
  rail: '<path d="M2 14 15 1m-5 21L23 9M6 17 17 6m-5 0h5v5M3 21l2-2"/>',
  flak: '<path d="m2 12 5-2-2-6 6 3 3-5 1 6 7-1-4 5 4 5-7-1-1 6-4-5-6 3 3-6Z"/><circle cx="12" cy="12" r="2"/>',
  system:
    '<circle cx="12" cy="12" r="3"/><circle cx="5" cy="5" r="2"/><circle cx="20" cy="18" r="2"/><path d="M3.3 7A10 10 0 0 0 17 20.7M7.1 3.3a10 10 0 0 1 14.4 12M6 12a6 6 0 0 0 6 6m6-6a6 6 0 0 0-6-6"/>',
  ship: '<path d="m12 2 5 9v8l-5-3-5 3v-8ZM4 12l-2 4v5l2-1m16-8 2 4v5l-2-1M12 9v4"/>',
  tech: '<path d="M9 2h6m-5 0v7L3 20l1 2h16l1-2-7-11V2M7 14h10m-5 4h1"/>',
  bookLog: '<path d="M4 3h16v18H4zM8 8h8m-8 4h8m-8 4h4"/>',
  battle:
    '<path d="m3 3 4 1 13 14-2 2L4 7ZM14 20l6-6m-1 5 3 3M14.5 7.5 18 4l3-1-1 4-3 3M4 15l5 5m-6 1 7-7"/>',
  menu: '<path d="M3 5h18M3 12h18M3 19h18"/>',
  help: '<circle cx="12" cy="12" r="10"/><path d="M9 9a3 3 0 1 1 4 2.8c-1 .4-1 1-1 2.2m0 3v.25"/>',
  alloy: '<path d="m2 16 4-9 10-4 5 5-4 9-10 4ZM6 7l5 5 10-4M7 21l4-9m4 2 2-4"/>',
  core: '<path d="m12 2 9 5v10l-9 5-9-5V7ZM3 7l9 5 9-5m-9 5v10m-5-7V9l5-3 5 3v6l-5 3Z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
  destination: '<path d="M9 5h12M9 12h12M9 19h12M3 5h1m-1 7h1m-1 7h1" stroke-width="2.2"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="1"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/>',
  locate:
    '<circle cx="12" cy="12" r="7"/><path d="M12 1v6m0 10v6M1 12h6m10 0h6"/><circle cx="12" cy="12" r="1"/>',
  target: '<path d="M2 8V3h5m10 0h5v5M2 16v5h5m10 0h5v-5M8 12l4-4 4 4-4 4Z"/>',
  hazard: '<path d="M12 3 1 21h22zM12 9v5m0 3v.5" stroke-width="2"/>',
  enemy: '<path d="M12 2 22 12 12 22 2 12ZM12 8v5m0 3v.1" stroke-width="2.2"/>',
  mine: '<path d="M4 4c7-4 16 5 16 12l-4-4-9 10-3-3 10-10Z" /><path d="m15 6 3-3 2 2-3 3"/>',
  base: '<path d="M2 21h20M4 21V10l8-6 8 6v11M8 21v-7h8v7M2 8l10-7 10 7"/>',
  salvage: '<path d="m2 14 5-4 5 4-5 4ZM12 14l5-4 5 4-5 4ZM7 10l5-4 5 4m-5-4V2m-5 16v3m10-3v3m-5-7v4"/>',
  engine: '<path d="m5 7 3-4h8l3 4v5H5Zm3 5-3 5h14l-3-5m-6 8v2m4-2v2"/>',
  beam: '<path d="M3 5h7v14H3m3-11v8M10 9l8 3-8 3M18 7v2m0 6v2m2-7 2-2m-2 6 2 2"/>',
  missile:
    '<path d="M9 10c3-4 7-7 12-7 0 5-3 9-7 12l-5-5Zm0 0-5 1-2 2 6 1 1-4Zm5 5-1 5-2 2-1-6 4-1ZM6 17l-3 3"/>',
  save: '<path d="M3 3h14l4 4v14H3zM7 3v6h9V3M7 21v-8h10v8"/>',
  export: '<path d="M12 2v14m-5-5 5 5 5-5M3 16v5h18v-5"/>',
  import: '<path d="M12 16V2m-5 5 5-5 5 5M3 16v5h18v-5"/>',
  radar:
    '<circle cx="12" cy="12" r="10"/><path d="m12 12 7-7m-1 7a6 6 0 1 1-6-6"/><circle cx="7" cy="9" r="1"/>',
  book: '<path d="M12 6C9 4 5 4 2 4v15c3 0 7 0 10 2 3-2 7-2 10-2V4c-3 0-7 0-10 2Zm0 0v15"/>',
  sound: '<path d="M11 3 5.5 8H2v8h3.5l5.5 5zM15.5 8a5.8 5.8 0 0 1 0 8m3-11.4a10 10 0 0 1 0 14.8"/>',
  muted: '<path d="M11 3 5.5 8H2v8h3.5l5.5 5zM16 9l6 6m0-6-6 6"/>',
  expand: '<path d="M9 3H3v6M15 3h6v6M9 21H3v-6m12 6h6v-6"/>',
  shrink: '<path d="M3 9h6V3m6 0v6h6M3 15h6v6m6 0v-6h6"/>',
  shield:
    '<path d="m12 2 8.5 3.5v5c0 5-3 9-8.5 12-5.5-3-8.5-7-8.5-12v-5L12 2Z"/><path d="M12 6v12M8.5 8.5v4"/>',
  crosshair:
    '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2"/><path d="M12 1v5m0 12v5M1 12h5m12 0h5"/>',
  drone: '<path d="m2 4 7 3 3-3 3 3 7-3-3 8-4 1-3 7-3-7-4-1zM8 10l4 2 4-2"/>',
  speed:
    '<path d="M3 19a10 10 0 1 1 18 0H3Zm9-4 5-7M12 5v2M5 8l2 2M3 14h2m14 0h2"/><circle cx="12" cy="15" r="1.5"/>',
  rotate: '<path d="m6 9-4 4 4 4m12-8 4 4-4 4M2 13h20"/>',
  left: '<path d="M15 5 8 12l7 7"/>',
  right: '<path d="m9 5 7 7-7 7"/>',
  go: '<path d="m3 4 7 8-7 8m10-16 7 8-7 8" stroke-width="3"/>',
  check: '<path d="m4 12 5 5L20 6" stroke-width="3"/>',
  close: '<path d="m5 5 14 14M5 19 19 5"/>',
  reset: '<path d="M3 12a9 9 0 1 1 3 6.7M3 4v8h8"/>',
  pause: '<path d="M7 4v16M17 4v16" stroke-width="4"/>',
  play: '<path d="m6 3 14 9-14 9z"/>',
  heat: '<path d="M7 21c-8-8 3-9 2-19 4 3 6 6 5 11 3-1 4-5 4-5s6 7 0 13"/>',
  arc: '<path d="M14 1 3 14h8l-1 9 11-13h-8z"/>',
  strike: '<path d="m12 2 10 16-7-2-3 6-3-6-7 2L12 2Z"/><path d="M12 8v6m-5-1h2m6 0h2"/>',
  repair: '<path d="m12 2 9 5v10l-9 5-9-5V7l9-5Z"/><path d="M12 7v10m-5-5h10" stroke-width="2.5"/>',
  jam: '<circle cx="12" cy="12" r="2"/><path d="M8 7a6.4 6.4 0 0 0 0 10m8 0a6.4 6.4 0 0 0 0-10M5 4a10.6 10.6 0 0 0 0 16m14 0a10.6 10.6 0 0 0 0-16"/>',
  recon:
    '<path d="M2 9V3h6m8 0h6v6m0 6v6h-6M8 21H2v-6M3 12q9-11 18 0-9 11-18 0Z"/><circle cx="12" cy="12" r="2"/>',
  orbit: '<path d="M2 15C0 11 5 7 12 7s12 4 10 8c-1 2-4 3-7 3m2-3-3 3 3 3M8 18c-3 0-5-1-6-3"/>',
  plus: '<path d="M5 12h14M12 5v14"/>',
  minus: '<path d="M5 12h14"/>',
  trophy: '<path d="M6 3h12v6c0 10-12 10-12 0zM6 5H2v2c0 4 2 5 5 5m11-7h4v2c0 4-2 5-5 5M12 17v4m-5 0h10"/>',
}
export const icon = (name, size = 22) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${symbols[name]}</svg>`
export const insignia = `<svg viewBox="0 0 64 50" fill="currentColor" aria-hidden="true"><path fill="var(--accent)" d="M32 0 48 29 32 20 16 29Z"/><path d="M0 7 16 15 12 22 5 18ZM64 7 48 15 52 22 59 18ZM8 24l24 13 24-13-6 11-18 10-18-10Z"/><path d="M32 25 41 30 32 35 23 30Z" fill="var(--accent)"/></svg>`
