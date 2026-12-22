// Reviewed reading rules for analytics/football/data/raw. Every correction the
// football centre makes to the source is declared here, never in the CSV files.

// [code, name, country code, tier]. Extra leagues have results, 1X2 odds and
// swapped dates only; see EXTRA below.
export const LEAGUES = [
  ['E0', 'Premier League', 'ENG', 1], ['E1', 'Championship', 'ENG', 2], ['E2', 'League One', 'ENG', 3], ['E3', 'League Two', 'ENG', 4], ['EC', 'National League', 'ENG', 5],
  ['SP1', 'La Liga', 'ESP', 1], ['SP2', 'Segunda División', 'ESP', 2],
  ['I1', 'Serie A', 'ITA', 1], ['I2', 'Serie B', 'ITA', 2],
  ['D1', 'Bundesliga', 'GER', 1], ['D2', '2. Bundesliga', 'GER', 2],
  ['F1', 'Ligue 1', 'FRA', 1], ['F2', 'Ligue 2', 'FRA', 2],
  ['T1', 'Süper Lig', 'TUR', 1],
  ['N1', 'Eredivisie', 'NED', 1],
  ['P1', 'Primeira Liga', 'POR', 1],
  ['B1', 'Pro League', 'BEL', 1],
  ['G1', 'Super League Greece', 'GRE', 1],
  ['SC0', 'Scottish Premiership', 'SCO', 1], ['SC1', 'Scottish Championship', 'SCO', 2], ['SC2', 'Scottish League One', 'SCO', 3], ['SC3', 'Scottish League Two', 'SCO', 4],
  ['ARG', 'Primera División', 'ARG', 1], ['AUT', 'Austrian Bundesliga', 'AUT', 1], ['BRA', 'Brasileirão Série A', 'BRA', 1], ['CHN', 'Chinese Super League', 'CHN', 1],
  ['DEN', 'Danish Superliga', 'DEN', 1], ['FIN', 'Veikkausliiga', 'FIN', 1], ['IRL', 'League of Ireland Premier Division', 'IRL', 1], ['JAP', 'J1 League', 'JPN', 1],
  ['MEX', 'Liga MX', 'MEX', 1], ['NOR', 'Eliteserien', 'NOR', 1], ['POL', 'Ekstraklasa', 'POL', 1], ['ROM', 'Romanian Liga I', 'ROM', 1],
  ['RUS', 'Russian Premier League', 'RUS', 1], ['SUI', 'Swiss Super League', 'SUI', 1], ['SWE', 'Allsvenskan', 'SWE', 1], ['USA', 'Major League Soccer', 'USA', 1],
];

export const COUNTRIES = {
  ENG: 'England', ESP: 'Spain', ITA: 'Italy', GER: 'Germany', FRA: 'France', TUR: 'Türkiye', NED: 'Netherlands', POR: 'Portugal', BEL: 'Belgium', GRE: 'Greece', SCO: 'Scotland',
  ARG: 'Argentina', AUT: 'Austria', BRA: 'Brazil', CHN: 'China', DEN: 'Denmark', FIN: 'Finland', IRL: 'Ireland', JPN: 'Japan', MEX: 'Mexico', NOR: 'Norway', POL: 'Poland',
  ROM: 'Romania', RUS: 'Russia', SUI: 'Switzerland', SWE: 'Sweden', USA: 'United States',
};

// The source swaps day and month in these divisions whenever the day is <= 12.
export const EXTRA = new Set(['ARG', 'AUT', 'BRA', 'CHN', 'DEN', 'FIN', 'IRL', 'JAP', 'MEX', 'NOR', 'POL', 'ROM', 'RUS', 'SUI', 'SWE', 'USA']);

// Seasons follow the calendar year here, with late finishes listed as
// [season, first date of the next season].
export const CALENDAR = {
  BRA: [['2020', '2021-04-01']],
  CHN: [['2021', '2022-03-01']],
  FIN: [], IRL: [], JAP: [], NOR: [], SWE: [], USA: [],
};

// Autumn-spring seasons turn over on 1 July, except where 2019-20 ran late.
export const TURNOVER_2020 = {
  AUT: '2020-08-15', DEN: '2020-08-15', E0: '2020-08-15', E1: '2020-08-15', G1: '2020-08-15', I1: '2020-08-15', I2: '2020-08-20',
  P1: '2020-08-15', POL: '2020-08-01', ROM: '2020-08-18', RUS: '2020-08-01', SC0: '2020-07-15', SP1: '2020-08-15', SP2: '2020-08-25', SUI: '2020-09-01', T1: '2020-08-15',
};

// Argentina changed its calendar several times: [first date, season].
export const ARGENTINA = [
  ['2012-07-01', '2012-13'], ['2013-07-01', '2013-14'], ['2014-07-01', '2014'], ['2015-01-01', '2015'], ['2016-01-01', '2016'], ['2016-07-01', '2016-17'],
  ['2017-07-01', '2017-18'], ['2018-07-01', '2018-19'], ['2019-07-01', '2019-20'], ['2020-10-01', '2020-21'], ['2021-02-01', '2021'], ['2022-01-01', '2022'], ['2023-01-01', '2023'], ['2024-01-01', '2024'],
];

// Divisions whose regular season is one plain home-and-away round robin.
// `until` marks the last such season where the format later changed.
export const ROUND_ROBIN = {
  E0: 1, E1: 1, E2: 1, E3: 1, EC: 1, SP1: 1, SP2: 1, I1: 1, I2: 1, D1: 1, D2: 1, F1: 1, F2: 1, T1: 1, N1: 1, P1: 1, B1: { until: '2022-23' }, G1: { until: '2018-19' },
  BRA: 1, JAP: 1, NOR: 1, SWE: 1, RUS: 1,
};

// Why a table computed from every match can differ from the official one.
export const FORMAT_NOTES = {
  ARG: 'Tournament formats changed almost every year; this table adds up every match in the season.',
  AUT: 'Since 2018–19 points are halved before the final groups; this table does not halve them.',
  B1: 'The title has been decided in play-offs since 2009–10, with points halved before them. Play-off matches are in the data from 2023–24.',
  CHN: 'The 2020 to 2022 seasons were played in groups and stages; this table adds up every match.',
  DEN: 'Since 2016–17 the season ends in championship and relegation groups; every match counts here.',
  EC: 'Promotion is settled in play-offs that are not in the data.',
  FIN: 'Since 2019 the season ends in split groups; every match counts here.',
  G1: 'Since 2019–20 the season ends in play-off groups; every match counts here.',
  MEX: 'Apertura, Clausura and their knockout rounds are added up into one table here.',
  POL: 'From 2013–14 to 2016–17 points were halved before the final groups; this table does not halve them.',
  ROM: 'Points are halved before the play-off groups in most seasons; this table does not halve them.',
  SC0: 'After 33 rounds the league splits in two, and a club in the top half finishes above every club in the bottom half.',
  SUI: 'Since 2023–24 the league splits into two groups after 33 rounds; every match counts here.',
  USA: 'Conference tables and the play-offs are added up into one table here.',
};

// Spelling variants and documented renames of the same club: source -> kept name.
export const ALIASES = {
  ARG: { 'Colon Santa FE': 'Colon Santa Fe' },
  BEL: { 'Mouscron-Peruwelz': 'Mouscron' },
  CHN: {
    'Shandong Luneng': 'Shandong Taishan', 'Shanghai SIPG': 'Shanghai Port', 'Guangzhou Evergrande': 'Guangzhou FC', 'Guangzhou R&F': 'Guangzhou City', 'Dalian Yifang F.C.': 'Dalian Pro',
    'Tianjin Quanjian': 'Tianjin Tianhai', 'Hangzhou Greentown': 'Zhejiang Professional', 'Zhejiang Greentown': 'Zhejiang Professional', Shijiazhuang: 'Cangzhou',
  },
  ENG: { "Nott'm Forest": 'Nottm Forest', Boston: 'Boston Utd', 'AFC Telford United': 'Telford United' },
  ESP: { 'U.Las Palmas': 'Las Palmas', Leonesa: 'Cultural Leonesa' },
  GER: { MGladbach: "M'gladbach", 'Preussen Munster': 'Preußen Münster' },
  GRE: { 'Athens Kallithea': 'Kallithea', 'OFI Crete': 'OFI' },
  NED: { 'Roda JC': 'Roda', Sparta: 'Sparta Rotterdam' },
  NOR: { HamKam: 'Ham-Kam' },
  POL: { 'Gornik Z.': 'Gornik Zabrze' },
  ROM: { 'U Craiova': 'Univ. Craiova' },
  RUS: { 'T. Moscow': 'Torpedo Moscow' },
  SCO: { Raith: 'Raith Rvs', 'FC Edinburgh': 'Edinburgh City' },
  SWE: { Oster: 'Osters' },
  TUR: { Oftasspor: 'Hacettepespor', Osmanlispor: 'Ankaraspor' },
};

// ClubElo spellings that differ from the match table: Elo name -> kept match name.
// Ambiguous pairs (merged, refounded or relocated clubs) are left unlinked on purpose.
export const ELO_ALIASES = {
  AUT: { 'Austria Wien': 'Austria Vienna', GAK: 'Grazer AK', Groedig: 'Grodig', Lustenau: 'A. Lustenau', 'Rapid Wien': 'SK Rapid', 'St Poelten': 'St. Polten', Wattens: 'Tirol', 'Wiener Neustadt': 'Neustadt', Wolfsberg: 'Wolfsberger AC' },
  DEN: { 'FC Kobenhavn': 'FC Copenhagen', Hvidovre: 'Hvidovre IF', Randers: 'Randers FC', SonderjyskE: 'Sonderjyske' },
  ESP: { Tarragona: 'Gimnastic' },
  FIN: { 'HJK Helsinki': 'HJK', 'Honka Espoo': 'Honka', 'Ilves Tampere': 'Ilves', Jyvaeskylae: 'JJK Jyvaskyla', Kuopio: 'KuPS', Seinajoki: 'SJK', 'TPS Turku': 'TPS', Vaasa: 'VPS' },
  FRA: { Gazelec: 'Ajaccio GFCO' },
  GRE: { Kalithea: 'Kallithea', Volou: 'Olympiakos Volou' },
  ITA: { Feralpisalo: 'FeralpiSalo' },
  NOR: { 'Bodoe Glimt': 'Bodo/Glimt', 'Odd Grenland': 'Odd', Sarpsborg: 'Sarpsborg 08' },
  POL: {
    Arka: 'Arka Gdynia', Belchatow: 'GKS Belchatow', Gornik: 'Gornik Zabrze', 'Gornik Leczna': 'Leczna', Katowice: 'GKS Katowice', Korona: 'Korona Kielce', LKS: 'LKS Lodz', Lech: 'Lech Poznan', Lechia: 'Lechia Gdansk',
    Lubin: 'Zaglebie', 'Miedz Legnica': 'Legnica', Nieciecza: 'Termalica B-B.', Plock: 'Wisla Plock', Pogon: 'Pogon Szczecin', 'Puszcza Niepolomice': 'Puszcza', Radomiak: 'Radomiak Radom',
    'Sandecja Nowy Sacz': 'Sandecja Nowy S.', Slask: 'Slask Wroclaw', Sosnowiec: 'Zaglebie Sosnowiec', Warta: 'Warta Poznan', Widzew: 'Widzew Lodz',
  },
  ROM: {
    'Arges Pitesti': 'FC Arges', Botosani: 'FC Botosani', Brasov: 'FC Brasov', Chiajna: 'Concordia', Clinceni: 'Academica Clinceni', Craiova: 'Univ. Craiova', 'Craiova 1948': 'U Craiova 1948', 'Dinamo Bucuresti': 'Din. Bucuresti',
    'Dunarea Calarasi': 'Calarasi', 'Gaz Metan': 'Gaz Metan Medias', Hermannstadt: 'FC Hermannstadt', Iasi: 'Poli Iasi', 'Otelul Galati': 'Otelul', 'Petrolul Ploiesti': 'Petrolul', 'Piatra Neamt': 'Ceahlaul',
    'Rapid Bucuresti': 'FC Rapid Bucuresti', Sepsi: 'Sepsi Sf. Gheorghe', Steaua: 'FCSB', 'Turnu Severin': 'CS Turnu Severin', 'Universitatea Cluj': 'U. Cluj', Voluntari: 'FC Voluntari',
  },
  RUS: {
    'Amkar Perm': 'Amkar', Anzhi: 'FK Anzi Makhackala', 'CSKA Moskva': 'CSKA Moscow', 'Dynamo Moskva': 'Dynamo Moscow', 'FC Khimki': 'Khimki', 'FC Krasnodar': 'Krasnodar', Khabarovsk: 'SKA Khabarovsk', 'Kryliya Sovetov': 'Krylya Sovetov',
    'Lok Moskva': 'Lokomotiv Moscow', Mordovia: 'M. Saransk', 'Nizhny Novgorod': 'Pari NN', Rostov: 'FK Rostov', 'Rotor Volgograd': 'R. Volgograd', 'Spartak Moskva': 'Spartak Moscow', Sverdlovsk: 'Ural', 'Terek Grozny': 'Akhmat Grozny',
    'Torpedo Moskva': 'Torpedo Moscow', Tula: 'Arsenal Tula', Volga: 'Volga N. Novgorod', Alanya: 'Vladikavkaz',
  },
  SWE: {
    Atvidaberg: 'Atvidabergs', Eskilstuna: 'AFC Eskilstuna', Goeteborg: 'Goteborg', Haecken: 'Hacken', 'IK Sirius': 'Sirius', Joenkoeping: 'Jonkopings', Malmoe: 'Malmo FF', Mjaellby: 'Mjallby', Norrkoeping: 'Norrkoping', Oerebro: 'Orebro',
    Oester: 'Osters', Ostersund: 'Ostersunds', Trelleborg: 'Trelleborgs', Vaesteras: 'Vasteras SK', Varbergs: 'Varberg',
  },
  TUR: { Ankaraguecue: 'Ankaragucu' },
};

// Readable names for the source's abbreviations: kept name -> shown name.
export const DISPLAY = {
  TUR: {
    'A. Sebatspor': 'Akçaabat Sebatspor', 'Ad. Demirspor': 'Adana Demirspor', 'Akhisar Belediyespor': 'Akhisarspor', Ankaragucu: 'Ankaragücü', Ankaraspor: 'Ankaraspor (Osmanlıspor)', Balikesirspor: 'Balıkesirspor', Besiktas: 'Beşiktaş', Buyuksehyr: 'İstanbul Başakşehir', Corum: 'Çorum FK',
    Diyarbakirspor: 'Diyarbakırspor', Elazigspor: 'Elazığspor', Erciyesspor: 'Kayseri Erciyesspor', 'Erzurum BB': 'BB Erzurumspor', Eskisehirspor: 'Eskişehirspor', Eyupspor: 'Eyüpspor', Fenerbahce: 'Fenerbahçe', Gaziantep: 'Gaziantep FK', Genclerbirligi: 'Gençlerbirliği',
    Goztep: 'Göztepe', Hacettepespor: 'Hacettepe (Oftaş)', Istanbulspor: 'İstanbulspor', Karabukspor: 'Karabükspor', Karagumruk: 'Fatih Karagümrük', Kasimpasa: 'Kasımpaşa', 'Mersin Idman Yurdu': 'Mersin İdman Yurdu', Rizespor: 'Çaykur Rizespor',
    'Siirt Jet-PA': 'Siirt Jetpaspor', Umraniyespor: 'Ümraniyespor', Yozgatspor: 'Yimpaş Yozgatspor',
  },
  ENG: {
    'Man City': 'Manchester City', 'Man United': 'Manchester United', 'Nottm Forest': 'Nottingham Forest', 'Sheffield Weds': 'Sheffield Wednesday', QPR: 'Queens Park Rangers', Wolves: 'Wolverhampton', 'West Brom': 'West Bromwich Albion', Tottenham: 'Tottenham Hotspur', Peterboro: 'Peterborough',
    'Bristol Rvs': 'Bristol Rovers', 'Dag and Red': 'Dagenham & Redbridge', 'Rushden & D': 'Rushden & Diamonds', Solihull: 'Solihull Moors', 'Boston Utd': 'Boston United', "King's Lynn": 'King’s Lynn',
  },
  ESP: {
    Alaves: 'Alavés', Alcorcon: 'Alcorcón', Almeria: 'Almería', 'Ath Bilbao': 'Athletic Bilbao', 'Ath Bilbao B': 'Athletic Bilbao B', 'Ath Madrid': 'Atlético Madrid', Betis: 'Real Betis', Cadiz: 'Cádiz', Castellon: 'Castellón', Celta: 'Celta Vigo', 'Celta B': 'Celta Vigo B', Cordoba: 'Córdoba',
    Espanol: 'Espanyol', Ferrol: 'Racing Ferrol', Gimnastic: 'Gimnàstic', Hercules: 'Hércules', Jaen: 'Real Jaén', 'La Coruna': 'Deportivo La Coruña', Leganes: 'Leganés', Logrones: 'Logroñés', Malaga: 'Málaga', 'Malaga B': 'Málaga B', Mirandes: 'Mirandés', Oviedo: 'Real Oviedo', Santander: 'Racing Santander',
    Sociedad: 'Real Sociedad', 'Sociedad B': 'Real Sociedad B', 'Sp Gijon': 'Sporting Gijón', Valladolid: 'Real Valladolid', Vallecano: 'Rayo Vallecano', Zaragoza: 'Real Zaragoza',
  },
  GER: {
    "M'gladbach": 'Borussia Mönchengladbach', Dortmund: 'Borussia Dortmund', Leverkusen: 'Bayer Leverkusen', 'Ein Frankfurt': 'Eintracht Frankfurt', 'FC Koln': '1. FC Köln', 'Fortuna Dusseldorf': 'Fortuna Düsseldorf', 'Frankfurt FSV': 'FSV Frankfurt', 'Greuther Furth': 'Greuther Fürth', Hamburg: 'Hamburger SV',
    Hertha: 'Hertha BSC', Lubeck: 'Lübeck', 'Munich 1860': '1860 München', Nurnberg: '1. FC Nürnberg', Osnabruck: 'Osnabrück', Saarbrucken: 'Saarbrücken', 'St Pauli': 'St. Pauli', 'Stuttgarter K': 'Stuttgarter Kickers', 'Wurzburger Kickers': 'Würzburger Kickers', 'CZ Jena': 'Carl Zeiss Jena', 'Ein Trier': 'Eintracht Trier',
  },
  ITA: { Milan: 'AC Milan', Verona: 'Hellas Verona', Sudtirol: 'Südtirol', Spal: 'SPAL', FeralpiSalo: 'FeralpiSalò', Albinoleffe: 'AlbinoLeffe' },
  FRA: { 'Paris SG': 'Paris Saint-Germain', 'St Etienne': 'Saint-Étienne', 'Ajaccio GFCO': 'Gazélec Ajaccio', Besancon: 'Besançon', Beziers: 'Béziers', 'Bourg Peronnas': 'Bourg-Péronnas', Chateauroux: 'Châteauroux', Creteil: 'Créteil', 'Evian Thonon Gaillard': 'Évian Thonon Gaillard', Nimes: 'Nîmes', Orleans: 'Orléans', Sete: 'Sète' },
  POR: { 'Sp Lisbon': 'Sporting CP', 'Sp Braga': 'Braga', Guimaraes: 'Vitória Guimarães', Setubal: 'Vitória Setúbal', Maritimo: 'Marítimo', 'Pacos Ferreira': 'Paços de Ferreira', Famalicao: 'Famalicão', Leiria: 'União de Leiria', Leixoes: 'Leixões', 'Uniao Madeira': 'União da Madeira', 'Est Amadora': 'Estrela da Amadora (to 2009)', Estrela: 'Estrela da Amadora', Academica: 'Académica', 'Academico Viseu': 'Académico de Viseu' },
  NED: { 'Den Haag': 'ADO Den Haag', 'For Sittard': 'Fortuna Sittard', Graafschap: 'De Graafschap', Nijmegen: 'NEC Nijmegen', Roda: 'Roda JC', Waalwijk: 'RKC Waalwijk', Zwolle: 'PEC Zwolle' },
  BEL: { Bergen: 'Mons', 'St Truiden': 'Sint-Truiden', 'St. Gilloise': 'Union Saint-Gilloise', Standard: 'Standard Liège', Waregem: 'Zulte Waregem', Louvieroise: 'La Louvière (to 2009)', 'RAAL La Louviere': 'RAAL La Louvière', Germinal: 'Germinal Beerschot' },
  GRE: { AEK: 'AEK Athens', Giannina: 'PAS Giannina', 'Olympiakos Volou': 'Olympiacos Volos', Olympiakos: 'Olympiacos', Kalamaria: 'Apollon Kalamarias' },
  SCO: { 'Airdrie Utd': 'Airdrieonians', Airdrie: 'Airdrieonians (to 2002)', 'Inverness C': 'Inverness Caledonian Thistle', 'Queen of Sth': 'Queen of the South', 'Raith Rvs': 'Raith Rovers', 'Albion Rvs': 'Albion Rovers', 'Queens Park': 'Queen’s Park', Partick: 'Partick Thistle', Morton: 'Greenock Morton', Stirling: 'Stirling Albion', 'East Stirling': 'East Stirlingshire' },
  BRA: { 'America MG': 'América Mineiro', 'Athletico-PR': 'Athletico Paranaense', 'Atletico GO': 'Atlético Goianiense', 'Atletico-MG': 'Atlético Mineiro', Avai: 'Avaí', 'Botafogo RJ': 'Botafogo', Ceara: 'Ceará', 'Chapecoense-SC': 'Chapecoense', Criciuma: 'Criciúma', Cuiaba: 'Cuiabá', 'Flamengo RJ': 'Flamengo', Goias: 'Goiás', Gremio: 'Grêmio', Nautico: 'Náutico', Parana: 'Paraná', 'Sao Paulo': 'São Paulo', Vasco: 'Vasco da Gama', Vitoria: 'Vitória' },
  AUT: { 'SK Rapid': 'Rapid Wien', 'Austria Vienna': 'Austria Wien', 'A. Klagenfurt': 'Austria Klagenfurt', 'A. Lustenau': 'Austria Lustenau', Tirol: 'WSG Tirol', Neustadt: 'Wiener Neustadt', 'St. Polten': 'St. Pölten', Grodig: 'Grödig' },
  SWE: { Goteborg: 'IFK Göteborg', Hacken: 'Häcken', 'Malmo FF': 'Malmö FF', Mjallby: 'Mjällby', Norrkoping: 'Norrköping', Orebro: 'Örebro', Osters: 'Öster', Ostersunds: 'Östersund', Jonkopings: 'Jönköping', Atvidabergs: 'Åtvidaberg', 'Vasteras SK': 'Västerås SK', Trelleborgs: 'Trelleborg' },
  RUS: { 'FK Anzi Makhackala': 'Anzhi Makhachkala', 'M. Saransk': 'Mordovia Saransk', 'R. Volgograd': 'Rotor Volgograd', 'Pari NN': 'Pari Nizhny Novgorod', Vladikavkaz: 'Alania Vladikavkaz' },
  ROM: { 'Din. Bucuresti': 'Dinamo București', 'FC Rapid Bucuresti': 'Rapid București', 'Univ. Craiova': 'Universitatea Craiova', 'U Craiova 1948': 'FC U Craiova 1948', 'U. Cluj': 'Universitatea Cluj', Ceahlaul: 'Ceahlăul Piatra Neamț', Concordia: 'Concordia Chiajna', Otelul: 'Oțelul Galați' },
  POL: { 'Termalica B-B.': 'Bruk-Bet Termalica', Zaglebie: 'Zagłębie Lubin', Leczna: 'Górnik Łęczna', Legnica: 'Miedź Legnica', 'Gornik Zabrze': 'Górnik Zabrze', 'Lech Poznan': 'Lech Poznań', 'Sandecja Nowy S.': 'Sandecja Nowy Sącz', Puszcza: 'Puszcza Niepołomice' },
  MEX: { 'U.A.N.L.- Tigres': 'Tigres UANL', 'U.N.A.M.- Pumas': 'Pumas UNAM', 'Club America': 'Club América', 'Guadalajara Chivas': 'Guadalajara (Chivas)' },
};

// Values outside these limits are impossible or typing errors and read as missing.
export const LIMITS = { fouls: 50, red: 5, handicap: 6, sideOdds: [1.01, 20], resultOdds: [1.001, 500], overround: [0.97, 1.25] };

// Ratings after this snapshot are the compiler's continuation, not ClubElo's.
export const ELO_LAST_ORIGINAL = '2025-06-01';
// A continued rating needs an original one at least this recent to start from.
export const ELO_SEED_LIMIT = '2024-06-01';
