// Small signs for the bar, drawn with the same line as everything else: the places, and the four sections one can build in.
const LINES = {
  home: 'M3 11.2 12 4l9 7.2M5.4 9.6V20h13.2V9.6M9.8 20v-5.6h4.4V20',
  store: 'M3.5 4v16M20.5 4v16M3.5 9.3h17M3.5 14.8h17M3.5 20h17M6.5 9.3V6h4v3.3M13.5 14.8v-3h4v3M7 20v-2.8h3V20',
  robots: 'M4 6h2M4 12h2M4 18h2M9 6h11M9 12h11M9 18h11',
  match: 'M4 4l11.5 11.5M20 4 8.5 15.5M4.5 13.5l6 6M19.5 13.5l-6 6M6.6 17.4 4 20M17.4 17.4 20 20',
  invite: 'M10 11.2a3.6 3.6 0 1 0 0-7.2 3.6 3.6 0 0 0 0 7.2M3.5 20c0-3.8 2.8-6 6.5-6 1.4 0 2.7.3 3.7.9M18 13.5v7M14.5 17h7',
  settings: 'M4 7h9M17.5 7H20M4 17h2.5M11 17h9M15.2 4.8v4.4M8.8 14.8v4.4',
  'bot/shop': 'M2.8 15.5 8 9h10.5l2.7 6.5zM7 19.2a2 2 0 1 0 0-4 2 2 0 0 0 0 4M17 19.2a2 2 0 1 0 0-4 2 2 0 0 0 0 4M10.5 9V6h5v3',
  'bot/yard': 'M2.5 16V8.5h8l2.5 4h8.5V16zM6.5 20.4a2.9 2.9 0 1 0 0-5.8 2.9 2.9 0 0 0 0 5.8M17.3 20.4a2.9 2.9 0 1 0 0-5.8 2.9 2.9 0 0 0 0 5.8M13 12.5 21 4.6',
  'mech/shop': 'M12 7.2a2.4 2.4 0 1 0 0-4.8 2.4 2.4 0 0 0 0 4.8M8.4 9.5h7.2v5H8.4zM8.4 10 5 14.5M15.6 10l3.4 4.5M10 14.5 9 21M14 14.5l1 6.5',
  'mech/yard': 'M7 4h10v7H7zM9.5 6.3h5v2.4h-5zM7 6 3 8v6.5M17 6l4 2v6.5M9 11l-2.5 4.5L8 21H4.5M15 11l2.5 4.5L16 21h3.5M10 11h4',
  tick: 'M4.5 12.5l5 5L19.5 7', open: 'M6 9.5l6 6 6-6',
};
export function icon(name, className = '') {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', `icon ${className}`.trim());
  svg.setAttribute('aria-hidden', 'true');
  path.setAttribute('d', LINES[name]);
  svg.append(path);
  return svg;
}
