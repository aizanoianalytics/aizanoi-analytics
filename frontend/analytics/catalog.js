const NEW_HR_DASHBOARDS = Object.freeze([
  Object.freeze({ title:'Personnel Attendance Control System (PACS)', summary:'Who came in, who was late and which shifts were missed: 22,080 invented attendance records for 120 people, by organization, person and calendar day. You can load your own Excel file.', href:'/analytics/dashboards/new-hr-collection/pacs/' }),
  Object.freeze({ title:'Recruitment Analytics Dashboard', summary:'Hiring from open position to first day: 5,000 invented requisitions, with a summary, pivot table, pipeline, placements and a PDF report. The interface is in Turkish.', href:'/analytics/dashboards/new-hr-collection/recruitment-analytics/' }),
]);

export const TABLEAU_EXTENSION_LINKS = Object.freeze([
  Object.freeze({
    title:'IGA HR Analytics — Date Picker',
    summary:'Set one date range for every worksheet you choose, even when their date fields have different names. Turkish and English; made for Tableau Desktop 2023.1.',
    href:'https://aizanoianalytics.com/analytics/tableau/igahranalytics_date_picker/',
  }),
  Object.freeze({
    title:'Download the date picker',
    summary:'igahranalytics_date_picker.trex. In Tableau Desktop: Objects → Extension → Access Local Extensions.',
    href:'https://aizanoianalytics.com/analytics/tableau/igahranalytics_date_picker/igahranalytics_date_picker.trex',
  }),
  Object.freeze({
    title:'Download Aizanoi Hello',
    summary:'aizanoi-hello.trex, a small test that shows whether extensions work on your computer. Add it the same way.',
    href:'https://aizanoianalytics.com/analytics/tableau/hello/aizanoi-hello.trex',
  }),
  Object.freeze({
    title:'Open Aizanoi Hello',
    summary:'The page Tableau loads. In an ordinary browser it shows its demo state.',
    href:'https://aizanoianalytics.com/analytics/tableau/hello/',
  }),
]);

/**
 * The public Analytics catalog. A new collection is registered here once; the
 * AizanoiOS Analytics app and /analytics/ both show it. The static cards in
 * analytics/index.html must say the same (tests/analytics-hub-ux.test.mjs).
 */
export const ANALYTICS_SETS = Object.freeze([
  Object.freeze({
    id:'aizanoi-markets',
    eyebrow:'MARKETS · DAILY CLOSING PRICES',
    title:'Aizanoi Markets',
    accent:'US + Crypto',
    interfaceLanguage:'English',
    interfaceLanguageCode:'en',
    summary:'Closing prices for the companies in the major US stock indexes and for 35 selected crypto assets. Daily history goes back to 2019, or to the first day the price source has; crypto also has recent four-hour prices.',
    description:'See what rose and fell, filter by exchange, index, price and performance, and open any stock or coin with its history, moving averages, RSI and MACD. Closing prices, not live quotes.',
    landing:'/analytics/markets/',
    source:'https://github.com/aizanoianalytics/aizanoi-analytics/tree/main/scripts/markets',
    sourceLabel:'Source & methodology',
    metrics:Object.freeze([
      Object.freeze({ value:'US', label:'stocks from the major indexes' }),
      Object.freeze({ value:'35', label:'selected crypto assets' }),
      Object.freeze({ value:'2019+', label:'daily price history' }),
      Object.freeze({ value:'4H', label:'recent crypto prices' }),
    ]),
    dashboards:Object.freeze([
      Object.freeze({ title:'US Markets', summary:'Companies in the major US indexes, plus a few widely followed names, on Nasdaq and NYSE. No funds and no over-the-counter stocks.', href:'/analytics/markets/?market=us' }),
      Object.freeze({ title:'Crypto', summary:'35 selected crypto assets priced in USDT, with the same rankings, filters and charts.', href:'/analytics/markets/?market=crypto' }),
    ]),
  }),
  Object.freeze({
    id:'football-centre',
    eyebrow:'FOOTBALL · RESULTS, TABLES AND ELO RATINGS SINCE 2000',
    title:'Football',
    accent:'Centre',
    interfaceLanguage:'English',
    interfaceLanguageCode:'en',
    summary:'League tables, results, club and match pages, Elo ratings, head-to-head records and long-run trends for 38 football leagues, worked out from more than 260,000 matches since 2000.',
    description:'Follow a club’s Elo rating over 26 years, open any season’s table, compare rivals and see how goals, home advantage, cards and odds have changed. Historical data, not live scores.',
    landing:'/analytics/football/',
    source:'https://github.com/aizanoianalytics/aizanoi-analytics/tree/main/analytics/football',
    sourceLabel:'Source & methodology',
    metrics:Object.freeze([
      Object.freeze({ value:'260,000+', label:'league matches' }),
      Object.freeze({ value:'38', label:'leagues in 27 countries' }),
      Object.freeze({ value:'1,210+', label:'clubs' }),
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
    eyebrow:'HUMAN RESOURCES · INVENTED SAMPLE DATA',
    title:'New HR',
    accent:'Collection',
    interfaceLanguage:'English (attendance), Turkish (recruitment)',
    interfaceLanguageCode:'en',
    summary:'Two complete HR dashboards filled with invented people: an attendance system with 22,080 records and a recruitment dashboard with 5,000 requisitions.',
    description:'Attendance and recruitment dashboards filled with invented people. Load your own Excel file and it stays on your computer; save the whole dashboard as one HTML file.',
    landing:'/analytics/dashboards/new-hr-collection/',
    source:'https://github.com/aizanoianalytics/aizanoi-analytics/tree/main/analytics/dashboards/new-hr-collection',
    sourceLabel:'Source & documentation',
    metrics:Object.freeze([
      Object.freeze({ value:'2', label:'dashboards' }),
      Object.freeze({ value:'27,080', label:'invented records' }),
      Object.freeze({ value:'0', label:'real employee records' }),
    ]),
    dashboards:NEW_HR_DASHBOARDS,
  }),
  Object.freeze({
    id:'tableau-extensions',
    eyebrow:'TABLEAU · DASHBOARD EXTENSIONS',
    title:'Tableau',
    accent:'Extensions',
    interfaceLanguage:'English',
    interfaceLanguageCode:'en',
    summary:'Two free extensions for Tableau dashboards: a date picker that sets one date range for many worksheets, and Aizanoi Hello, a small test that shows whether extensions work on your computer.',
    description:'A date picker that sets one date range for many worksheets, and a small connection test. Download the file and add it in Tableau Desktop. Neither reads the rows in your workbook.',
    landing:'/analytics/tableau/',
    source:'https://github.com/aizanoianalytics/aizanoi-analytics/tree/main/frontend/analytics/tableau',
    sourceLabel:'Source & documentation',
    metrics:Object.freeze([
      Object.freeze({ value:'0', label:'data permissions requested' }),
      Object.freeze({ value:'1.10.0', label:'Tableau Extensions API' }),
      Object.freeze({ value:'2023.1', label:'Tableau Desktop version it is made for' }),
      Object.freeze({ value:'0', label:'third-party requests' }),
    ]),
    dashboards:TABLEAU_EXTENSION_LINKS,
  }),
]);

export function analyticsSetById(id) {
  return ANALYTICS_SETS.find((set) => set.id === id) || null;
}
