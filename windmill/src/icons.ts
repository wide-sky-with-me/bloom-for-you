const paths = {
  meteor: 'M14 11 22 3M10 8l6-6M16 14l6-6M10 10l1.5 3.6L15 15l-3.5 1.6L10 20l-1.6-3.4L5 15l3.4-1.4ZM4 5v4M2 7h4',
  heart: 'M12 21 3.5 12.4C-2 6.5 6-1 12 6c6-7 14 0.5 8.5 6.4Z',
  hands: 'M2 7l4-3 4 2h5l7 5-4 5-5-4-3 2a2 2 0 0 1-3-3l5-5M3 10l-1 3 7 6c2 2 4 0 3-1l-2-2m2 2c2 2 4 0 3-1l-2-2m2 2c2 1 4 0 3-1',
  walk: 'M13 4a1.5 1.5 0 1 0 3 0 1.5 1.5 0 0 0-3 0ZM5 12l2-3 5-2 4 5 4 1M12 7l-2 7 5 2 2 6M10 14l-2 4-5 3',
  pair: 'M9 8a3 3 0 1 1-6 0 3 3 0 1 1 6 0M2 19v-2a4 4 0 0 1 8 0v2M21 8a3 3 0 1 1-6 0 3 3 0 1 1 6 0M14 19v-2a4 4 0 0 1 8 0v2',
  bloom: 'M12 22v-8M12 20Q4 21 4 15q6-1 8 5m0-2q2-5 8-4-1 5-8 4M12 4C5-2 0 9 7 10q0 5 5 4 5 1 5-4c7-1 2-12-5-6ZM14 8a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  fruit: 'M12 9Q4 5 4 13q1 10 8 8 7 2 8-8 0-8-8-4ZM12 9q0-7 7-7-1 6-7 6L8 3',
  bulb: 'M9 17h6c0-4 4-4 4-9a7 7 0 0 0-14 0c0 5 4 5 4 9ZM10 21h4',
  fountain: 'M12 16V5m-3 1q3-6 6 0M4 12q2-7 8 1 6-8 8-1M2 16h20l-4 5H6Z',
  mill: 'M12 12 5 5l3-3 4 10 7-7 3 3-10 4 7 7-3 3-4-10-7 7-3-3 10-4Z',
  mail: 'M3 5h18v14H3ZM4 6l8 7 8-7',
  tea: 'M3 9h14v5a6 6 0 0 1-6 6H9a6 6 0 0 1-6-6ZM17 10h2a3 3 0 1 1 0 6h-2M7 6c2-2-2-2 0-4M12 6c2-2-2-2 0-4',
  music: 'M9 17V5l11-2v12M9 9l11-2M9 17c0 5-7 6-7 2 0-3 4-4 7-3M20 15c0 5-7 6-7 2 0-3 4-4 7-3',
  wave: 'M5 4 2 8m17-5 3 4M9 12 6 7c-1-2-4-1-3 1l5 10c4 8 16 2 13-5l-2-5c-.8-2-3-1-2.5 1L17 11l-4-8c-1-2-3.5-1-2.5 1l2 5-3-5c-1-2-4-1-3 1l3 6',
  sun: 'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0Z',
  sunset: 'M3 17h18M6 21h12M6 14a6 6 0 0 1 12 0M12 2v3M3 6l2 2m16-2-2 2',
  moon: 'M20.8 14.3A9.2 9.2 0 0 1 9.7 3.2 9.2 9.2 0 1 0 20.8 14.3Z',
  locate: 'M12 2v4m0 12v4M2 12h4m12 0h4M12 4a8 8 0 1 0 0 16 8 8 0 1 0 0-16M12 10a2 2 0 1 0 0 4 2 2 0 1 0 0-4',
  rain: 'M5 14A4 4 0 0 1 6 6a6.5 6.5 0 0 1 12 2 3.5 3.5 0 0 1 1 7M9 13l-2 5m7-5-3 8m7-4-1.5 4',
  storm: 'M6 15A4.5 4.5 0 0 1 6 6 6.5 6.5 0 0 1 18 8a3.5 3.5 0 0 1 0 7M13 10l-4 6h5l-4 6',
  cloud: 'M7 19a5 5 0 0 1-1-9.9 6.7 6.7 0 0 1 13 1.4A4.4 4.4 0 0 1 18 19Z',
  mist: 'M6 11a3 3 0 0 1 .5-6 5 5 0 0 1 9.1 1A2.8 2.8 0 1 1 17 11ZM2 15h15m-11 4h16',
  snow: 'M12 2v20M3.34 7l17.32 10M3.34 17 20.66 7M9 4l3 3 3-3M9 20l3-3 3 3M3 10l4.5-.6L6 5m12 14-1.5-4.4L21 14M3 14l4.5.6L6 19m12-14-1.5 4.4 4.5.6',
  camera: 'M3 7h4l2-3h6l2 3h4q1 0 1 2v9q0 2-2 2H4q-2 0-2-2V9q0-2 1-2ZM16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
  expand: 'M3 9V4h5m8 0h5v5m0 6v5h-5m-8 0H3v-5',
  shrink: 'M8 4v5H3m18 0h-5V4m0 16v-5h5M3 15h5v5',
  hide: 'M3 3l18 18M9 5.6a11 11 0 0 1 3-.4c6 0 10 6.8 10 6.8a20 20 0 0 1-3 4M5 8a19 19 0 0 0-3 4s4 6.8 10 6.8a10 10 0 0 0 4-.8M10 10a3 3 0 0 0 4 4',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  info: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 11v5m0-9v.5',
  sliders: 'M3 7h3m5 0h10M3 17h10m5 0h3M11 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0ZM18 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z',
  map: 'M2 5l6-2 8 3 6-2v15l-6 2-8-3-6 2ZM8 3v15m8-12v15',
  close: 'M6 6l12 12M6 18 18 6',
  down: 'M6 9l6 6 6-6',
  up: 'M6 15l6-6 6 6',
  play: 'M6 4.8q0-1.5 1.4-.7l12 7q1.4.9 0 1.8l-12 7Q6 20.7 6 19.2Z',
  pause: 'M6 5h3v14H6ZM15 5h3v14h-3Z',
  orbit: 'M12 2v5m0 10v5M21 7v5h-5M21 12c-1-6-18-6-18 0s15 6 17 2.5',
  reset: 'M3 5v6h6m-6 0a9 9 0 1 1 1.7 6',
  house: 'M2 11 12 3l10 8M5 9v12h5v-7h4v7h5V9',
};

export function setIcon(element: HTMLElement, name: keyof typeof paths) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(svg.namespaceURI, 'path');
  path.setAttribute('d', paths[name]);
  if (name === 'play' || name === 'pause') path.setAttribute('fill', 'currentColor');
  svg.append(path);
  element.replaceChildren(svg);
}

for (const element of document.querySelectorAll<HTMLElement>('[data-icon]')) {
  setIcon(element, element.dataset.icon as keyof typeof paths);
}
