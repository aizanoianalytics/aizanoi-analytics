const NEW_HR_DASHBOARDS = Object.freeze([
  Object.freeze({ title:'Personnel Attendance Control System (PACS)', summary:'Workforce attendance tracking, shift adherence and compliance intelligence over 22,080 synthetic swipe records with overview matrix, organization/person/calendar detail and Excel loader.', href:'/analytics/dashboards/new-hr-collection/pacs/' }),
  Object.freeze({ title:'Recruitment Analytics Dashboard', summary:'Talent acquisition operations on 5,000 synthetic requisition records: executive dashboard, cumulative pivot, pipeline, placements and PDF report. Interface in Turkish.', href:'/analytics/dashboards/new-hr-collection/recruitment-analytics/' }),
]);

export const TABLEAU_EXTENSION_LINKS = Object.freeze([
  Object.freeze({
    title:'IGA HR Analytics — Date Picker',
    summary:'Apply one inclusive date range to every configured worksheet (per-sheet DATE/DATETIME captions, TR/EN, presets). Target Tableau Desktop 2023.1.',
    href:'https://aizanoianalytics.com/analytics/tableau/igahranalytics_date_picker/',
  }),
  Object.freeze({
    title:'Download date picker .trex manifest',
    summary:'igahranalytics_date_picker.trex — add via Tableau Desktop Objects → Extension → Access Local Extensions.',
    href:'https://aizanoianalytics.com/analytics/tableau/igahranalytics_date_picker/igahranalytics_date_picker.trex',
  }),
  Object.freeze({
    title:'Download .trex manifest',
    summary:'aizanoi-hello.trex — add via Tableau Desktop Objects → Extension → Access Local Extensions.',
    href:'https://aizanoianalytics.com/analytics/tableau/hello/aizanoi-hello.trex',
  }),
  Object.freeze({
    title:'Open the pilot app',
    summary:'The hosted extension page. In a plain browser it shows the Demo state.',
    href:'https://aizanoianalytics.com/analytics/tableau/hello/',
  }),
]);

/**
 * Canonical public Analytics catalog. A new production collection is registered
 * here once, then both /analytics/ and the AizanoiOS Analytics app consume it.
 */
export const ANALYTICS_SETS = Object.freeze([
  Object.freeze({
    id:'aizanoi-markets',
    eyebrow:'MARKET INTELLIGENCE · MULTI-PROVIDER DAILY CLOSE DATA',
    title:'Aizanoi Markets',
    accent:'US + Crypto',
    interfaceLanguage:'English',
    interfaceLanguageCode:'en',
    summary:'A static-first market intelligence surface covering a focused union of major US equity indexes and a selected 35-asset crypto universe, with daily history from 2019 or the provider’s first availability and recent four-hour observations where available.',
    description:'Rank daily closes, filter by exchange, index, price and performance, and open any instrument with its history, moving averages, RSI and MACD. Files are refreshed by private automation and loaded on demand.',
    landing:'/analytics/markets/',
    source:'https://github.com/aizanoianalytics/aizanoi-analytics/tree/main/scripts/markets',
    sourceLabel:'Source & methodology',
    metrics:Object.freeze([
      Object.freeze({ value:'US', label:'major listed exchanges, excluding OTC' }),
      Object.freeze({ value:'35', label:'selected crypto assets' }),
      Object.freeze({ value:'2019+', label:'daily market history' }),
      Object.freeze({ value:'4H', label:'recent interval where available' }),
    ]),
    dashboards:Object.freeze([
      Object.freeze({ title:'US Markets', summary:'Active equities across Nasdaq, NYSE, NYSE American, NYSE Arca and Cboe BZX, excluding OTC venues, ETFs and test listings.', href:'/analytics/markets/?market=us' }),
      Object.freeze({ title:'Crypto', summary:'The selected 35-asset crypto universe with corrected upstream instrument identifiers and the same analytical lens.', href:'/analytics/markets/?market=crypto' }),
    ]),
  }),
  Object.freeze({
    id:'football-centre',
    eyebrow:'FOOTBALL · RESULTS, TABLES AND ELO RATINGS SINCE 2000',
    title:'Football',
    accent:'Centre',
    interfaceLanguage:'English',
    interfaceLanguageCode:'en',
    summary:'League tables, results, club and match pages, Elo ratings, head-to-head records and long-run trends for 38 football leagues, computed from more than 260,000 matches since 2000.',
    description:'Follow a club’s Elo rating over 26 years, open any season’s table, compare rivals and see how goals, home advantage, cards and odds have changed. Historical data, not live scores.',
    landing:'/analytics/football/',
    source:'https://github.com/aizanoianalytics/aizanoi-analytics/tree/main/analytics/football',
    sourceLabel:'Source & methodology',
    metrics:Object.freeze([
      Object.freeze({ value:'238,000+', label:'league matches' }),
      Object.freeze({ value:'38', label:'leagues in 27 countries' }),
      Object.freeze({ value:'1,190+', label:'clubs' }),
      Object.freeze({ value:'Since 2000', label:'seasons covered' }),
    ]),
    dashboards:Object.freeze([
      Object.freeze({ title:'Leagues and clubs', summary:'Tables, results by date, statistics and every season for 38 leagues, with a page for each club and match.', href:'/analytics/football/' }),
      Object.freeze({ title:'Elo ratings', summary:'Our own club ratings on any half-monthly date since July 2000, with yearly movers and country strength.', href:'/analytics/football/#/elo' }),
      Object.freeze({ title:'Compare clubs', summary:'Elo history and the full head-to-head record of any two clubs.', href:'/analytics/football/#/compare' }),
      Object.freeze({ title:'League trends', summary:'Goals, home advantage, shots, corners, cards and favourites by league and season.', href:'/analytics/football/#/trends' }),
    ]),
  }),
  Object.freeze({
    id:'new-hr-collection',
    eyebrow:'LIVE ANALYTICS COLLECTION · SYNTHETIC SAMPLE DATA',
    title:'New HR',
    accent:'Collection',
    interfaceLanguage:'English (attendance), Turkish (recruitment)',
    interfaceLanguageCode:'en',
    summary:'Two standalone HR analytics surfaces shipped as full-featured self-contained documents: a Personnel Attendance Control System (PACS) over 22,080 synthetic swipe records and a Recruitment Analytics dashboard over 5,000 synthetic requisition records.',
    description:'Attendance adherence, compliance and talent acquisition analytics on fictional sample data. Each dashboard loads its own data locally and offers Excel import plus portable HTML export without any server.',
    landing:'/analytics/dashboards/new-hr-collection/',
    source:'https://github.com/aizanoianalytics/aizanoi-analytics/tree/main/analytics/dashboards/new-hr-collection',
    sourceLabel:'Source & documentation',
    metrics:Object.freeze([
      Object.freeze({ value:'2', label:'live dashboard surfaces' }),
      Object.freeze({ value:'27,080', label:'synthetic records' }),
      Object.freeze({ value:'0', label:'real employee records' }),
    ]),
    dashboards:NEW_HR_DASHBOARDS,
  }),
  Object.freeze({
    id:'tableau-extensions',
    eyebrow:'EXTENSION PILOT · TABLEAU DASHBOARD EXTENSION',
    title:'Tableau Extensions',
    accent:'Pilot',
    interfaceLanguage:'English',
    interfaceLanguageCode:'en',
    summary:'Aizanoi Hello is a Tableau Dashboard Extension connectivity pilot published from the static site. It verifies handshake and hosting inside Tableau Desktop and reads no dashboard, worksheet or data source information.',
    description:'Download the .trex manifest and add it locally from Tableau Desktop through Objects → Extension → Access Local Extensions. Dummy/demo content only; no real corporate data is read.',
    landing:'/analytics/tableau/',
    source:'https://github.com/aizanoianalytics/aizanoi-analytics/tree/main/frontend/analytics/tableau',
    sourceLabel:'Source & documentation',
    metrics:Object.freeze([
      Object.freeze({ value:'0', label:'data permissions requested' }),
      Object.freeze({ value:'1.10.0', label:'pinned Extensions API (MIT)' }),
      Object.freeze({ value:'2023.1', label:'target Tableau Desktop' }),
      Object.freeze({ value:'0', label:'third-party requests' }),
    ]),
    dashboards:TABLEAU_EXTENSION_LINKS,
  }),
]);

export function analyticsSetById(id) {
  return ANALYTICS_SETS.find((set) => set.id === id) || null;
}
