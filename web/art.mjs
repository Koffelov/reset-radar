const icons = {
  globe: '<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>',
  moon: '<path d="M20.8 13.6A9 9 0 0 1 10.4 3.2a9 9 0 1 0 10.4 10.4Z"/>',
  sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/>',
  down:'<path d="m6 9 6 6 6-6"/>',
  close:'<path d="m6 6 12 12M6 18 18 6"/>',
  menu:'<path d="M3 6h18M3 12h18M3 18h18"/>',
  calendar:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7.5 3v4m9-4v4M3 10h18M8 14h.1m3.9 0h.1m3.9 0h.1M8 17.5h.1m3.9 0h.1"/>',
  refresh:'<path d="M20.5 10A8.6 8.6 0 0 0 6 6L3.5 9m0 0V3.5m0 5.5H9m-5.5 5A8.6 8.6 0 0 0 18 18l2.5-3m0 0v5.5m0-5.5H15"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  right:'<path d="M9 5l7 7-7 7"/>',
  arrow:'<path d="M6 18 18 6M6 6h12v12"/>',
  x:'<path stroke="none" fill="currentColor" d="M18.8 2h3.3l-7.3 8.4L23.4 22h-6.7l-5.3-7-6.1 7H2l7.9-9L1.6 2h6.9l4.8 6.4zM17.9 20h1.8L7.5 3.9h-2z"/>',
  badge:'<path fill="#239bfa" stroke="none" d="M12 0l3.1 2.2 3.9-.1 1.1 3.8 3.1 2.1-1 4 1 3.8-3.1 2.3-1.1 3.8-3.9-.1L12 24l-3.1-2.2-3.9.1-1.1-3.8-3.1-2.3 1-3.8-1-4 3.1-2.1L5 2.1l3.9.1z"/><path stroke="white" stroke-width="2.4" d="m7.6 12.2 2.8 2.8 6-6"/>',
  lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/>',
  plus:'<path d="M5 12h14M12 5v14"/>',
  edit:'<path d="M4 20h4L21 7l-4-4L4 16zM14 6l4 4"/>',
  help:'<circle cx="12" cy="12" r="9"/><path d="M9.3 9a2.8 2.8 0 1 1 4 2.6C12.2 12.2 12 12.5 12 14m0 3h.01"/>'
};
export function icon(name, size = 18) {
  return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">${icons[name]}</svg>`;
}

// Small sprites for the daily outlook. Each row is a run on the pixel grid.
const sprites = {
  announced: [
    "        nnnnnn    ",
    "       nwwwwon    ",
    "      nwyyyon   o ",
    "     nwyyyon   oyo",
    "  y  nwyyyon    o ",
    " ywy nwyyon       ",
    "  y nwyyynnnnnnn  ",
    "   nwyyyyyyyoon   ",
    "  nwwwwyyyyoon    ",
    "  nnnnnnyyyon     ",
    "       nyyon      ",
    "      nyyon    y  ",
    "     nyyon    ywy ",
    "     nyon      y  ",
    "    nyon          ",
    "   noon           ",
    "   nn             "
  ],
  done:[
    "      gggggg      ",
    "    ggmmmmmmgg    ",
    "   gmwwmmmmmmmg   ",
    "  gmwmmmmmmmmmdg  ",
    "  gwmmmmmmmmwwdg  ",
    " gmmmmmmmmmwwwmdg ",
    " gmmmmmmmmwwwmmdg ",
    " gmmwwmmmwwwmmmdg ",
    " gmwwwwmwwwmmmmdg ",
    " gmmwwwwwwmmmmmdg ",
    " gmmmwwwwmmmmmmdg ",
    "  gmmmwwmmmmmmddg ",
    "  gdmmmmmmmmmddg  ",
    "   gddmmmmmdddg   ",
    "    ggddddddgg    ",
    "      gggggg      "
  ],
  quiet:[
    "      sssss       ",
    "    sswwwwwss     ",
    "   swwwwwwwbbs    ",
    "   swwwwwwwwbs    ",
    " sswwwwwwwwwbbss  ",
    "swwwwwwwwwwwwwwbs ",
    "swwwwwwwwwwwwwwbs ",
    "sbbwwwwwwwwwwwbbs ",
    " sbbbbbbbbbbbbbs  ",
    "  sssssssssssss   "
  ],
  hint:[
    "      ffffff      ",
    "    ffqqqqqqff    ",
    "   fqwqyyyyyyqf   ",
    "  fqwyyffffyyyof  ",
    "  fwyyffyyffyyof  ",
    " fqyyyffyyffyyyof ",
    " fqyyyyyyfffyyyof ",
    " fqyyyyyfffyyyyof ",
    " fqyyyyyffyyyyyof ",
    " fqyyyyyyyyyyyyof ",
    " fyyyyyyffyyyyyof ",
    "  fyyyyyffyyyyof  ",
    "  foyyyyyyyyyoof  ",
    "   fooyyyyyooof   ",
    "    ffooooooff    ",
    "      ffffff      "
  ]
};
const palette = {
  n:"#483049", f:"#ab5708", y:"#ffd029", o:"#ee8b12", q:"#ffed91", w:"#fff",
  g:"#138061", m:"#47dc9e", d:"#19b584", s:"#91a3bf", b:"#c9d7ed"
};
export function pixel(kind) {
  const sprite = sprites[kind] || sprites.quiet;
  let paths = {};
  sprite.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const c = row[x];
      if (c === " ") continue;
      paths[c] = (paths[c] || "") + `M${x} ${y}h1v1h-1z`;
    }
  });
  return `<svg class="pixel" aria-hidden="true" viewBox="0 0 18 ${sprite.length}" width="46" height="${sprite.length * 2.55}" shape-rendering="crispEdges">${Object.entries(paths).map(([c,path]) => `<path fill="${palette[c]}" d="${path}"/>`).join("")}</svg>`;
}
