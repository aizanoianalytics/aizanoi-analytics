// Shirt colours for the small two-colour mark beside a club's name. Typed by hand from the clubs' usual
// home colours; no crest or logo is drawn. A club that is not listed simply gets no mark.
const SHIRTS = {
  'adana-demirspor': ['#12326e', '#5fb6e8'], alanyaspor: ['#f58220', '#00763a'], amedspor: ['#00843f', '#d4202a'], ankaragucu: ['#12224f', '#ffd100'],
  antalyaspor: ['#d1122b', '#ffffff'], arsenal: ['#d8142b', '#ffffff'], 'aston-villa': ['#7a003c', '#95bfe5'], barcelona: ['#a50044', '#004d98'],
  'bayern-munich': ['#d4002a', '#ffffff'], besiktas: ['#111111', '#ffffff'], bournemouth: ['#c8102e', '#111111'], 'caykur-rizespor': ['#00843f', '#00539f'],
  chelsea: ['#034694', '#ffffff'], 'corum-fk': ['#c8202e', '#111111'], erzurumspor: ['#1064b0', '#ffffff'], eyupspor: ['#6b45a0', '#ffe14a'],
  'fatih-karagumruk': ['#111111', '#d0202e'], fenerbahce: ['#0a2463', '#ffe100'], galatasaray: ['#a90432', '#fdb912'], 'gaziantep-fk': ['#c8202e', '#111111'],
  genclerbirligi: ['#d81e27', '#111111'], goztepe: ['#d81e27', '#ffd400'], hatayspor: ['#7a1532', '#ffffff'], inter: ['#0b4ea2', '#111111'],
  'istanbul-basaksehir': ['#f26a1b', '#14284b'], istanbulspor: ['#111111', '#ffdd00'], kasimpasa: ['#1b3a7a', '#ffffff'], kayserispor: ['#d81e27', '#ffd200'],
  kocaelispor: ['#00753a', '#111111'], konyaspor: ['#007a3d', '#ffffff'], liverpool: ['#c8102e', '#ffffff'], 'manchester-city': ['#6cabdd', '#ffffff'],
  'manchester-united': ['#d3171e', '#111111'], 'paris-saint-germain': ['#0a2a5e', '#d8142b'], pendikspor: ['#c8232a', '#ffffff'], 'real-madrid': ['#ffffff', '#c9a94a'],
  samsunspor: ['#da1a32', '#ffffff'], sivasspor: ['#d8232a', '#ffffff'], trabzonspor: ['#7b1733', '#5bb5e5'],
};
export const shirtOf = (slug) => SHIRTS[slug] ?? null;
