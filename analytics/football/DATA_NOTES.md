# Club football data notes

Checked against the source commit recorded in `data/source.json`.

## Provenance and reuse

- **Compiler:** Adam Gábor (`xgabora`), *Club Football Match Data*, MIT licence. The licence text is kept beside the files and the citation is in `data/source.json`.
- **Football-Data.co.uk:** results, match statistics and odds. Its data page offers the files to private individuals. It rules out commercial use and "data training products using automated bots/scrapers/AI", and says the files are updated at least twice a week (read 2026-12-22). Its owner granted permission on 22 December 2026 to fetch the files automatically and to show them on this site.

The MIT grant is the compiler's own and cannot by itself license what the origin site may hold. That permission is what lets this repository fetch the files and show them automatically: the schedule (`scripts/football/scheduled-update.sh` with the systemd timer in `infra/systemd/`) asks for them on Monday and Thursday mornings Europe/Istanbul, sends the changes through a pull request, merges only when every check is green and deploys the merged commit. It stops asking at once if the site answers 401, 403 or 429, and it never retries sooner. How to stop the timer, how to run the script by hand and what it refuses to publish on its own are written down in [`UPDATING.md`](UPDATING.md).

Credit both sources wherever the data is shown, and do not use it commercially without permission.

## What was removed

The source also holds Elo ratings from ClubElo and the compiler's continuation of them. None of that is kept here: `EloRatings.csv` is left out, and `HomeElo`, `AwayElo` and the four `Form*` columns are cut from `Matches.csv`. The other 42 columns are unchanged, cell for cell; the blank line in the middle of the file is dropped. `data/source.json` records the checksum of the original and of this version.

## Coverage

Real match dates after the date correction described below.

| Group | Divisions | From | To | Shots, corners, fouls, cards |
|---|---|---|---|---|
| Main leagues | 22 in 11 countries: B1, D1–D2, E0–E3, EC, F1–F2, G1, I1–I2, N1, P1, SC0–SC3, SP1–SP2, T1 | 2000–2001 (EC 2011, G1 2005) | 29 August – 3 September 2026 | From 2000–01 in England, Scotland and Germany, 2005–06 in the top flights of Spain and Italy, 2006–07 in France and August 2017 elsewhere, T1 included; several of them with gaps |
| Extra leagues | 16: ARG, AUT, BRA, CHN, DEN, FIN, IRL, JAP, MEX, NOR, POL, ROM, RUS, SUI, SWE, USA | 2012 (CHN 2014) | 29 September – 18 October 2024 | None |

There are no players, scorers, line-ups, transfers, domestic cups or European matches.

## Defects to handle

1. **Day and month are swapped in the 16 extra leagues whenever the day is 12 or lower.** `2016-11-12` for Chapecoense v Atlético-MG is really 11 December 2016. In these leagues only 43% of the affected rows fall between Friday and Sunday as written; swapped, 78% do, the same as the rows that cannot be affected. The raw maximum date, 8 December 2024, is therefore 12 August 2024, and the last real match is on 18 October 2024. The 22 main leagues are not affected.
2. **Club names vary.** Examples: `Nottm Forest` / `Nott'm Forest`, `MGladbach` / `M'gladbach`, `Preussen Munster` / `Preußen Münster`, and a trailing space on `Ajax ` and eight others.
3. **Many seasons are incomplete, above all from 2001 to 2005.** See the list below, and check match counts before showing a final table.
4. **Four matches have no result:** Niki Volos v OFI (2015-05-10), Chapecoense v Atlético-MG (2016), Panathinaikos v Olympiakos (2019-03-17) and Bastia v Red Star (2025-12-05).
5. **A few values are impossible**, such as 145 home fouls, 9 away red cards, a handicap of −99.9 and odds of 0. Treat them as missing.
6. **`King's Lynn`** carries a control character (U+0092) in place of its apostrophe.
7. **Blank means missing, never zero.** The six `C_*` cluster columns are the compiler's model output and are blank for the newest 8,301 rows.

## Incomplete seasons

Expected totals are a full home-and-away schedule, or the usual size of that division. Not listed: seasons that really were cut short (2019–20 in Belgium, England below the second tier, France, the Netherlands and Scotland; 2020–21 in the English fifth tier and Scotland below the top), because every match played is here.

| Division | No matches at all | Matches missing |
|---|---|---|
| E0 | – | 2003-04 (335 of 380), 2004-05 (335 of 380) |
| E1 | – | 2002-03 (520 of 552), 2004-05 (392 of 552) |
| E2 | – | 2002-03 (351 of 552), 2003-04 (504 of 552), 2004-05 (376 of 552), 2024-25 (549 of 552) |
| E3 | – | 2000-01 (54 of 552), 2002-03 (335 of 552), 2003-04 (472 of 552), 2004-05 (440 of 552), 2024-25 (548 of 552) |
| EC | – | 2024-25 (180 of 552) |
| SP1 | 2006-07 | 2004-05 (268 of 380) |
| SP2 | 2006-07 | 2001-02 (414 of 462), 2002-03 (239 of 462), 2003-04 (158 of 462), 2007-08 (446 of 462) |
| I1 | – | 2003-04 (194 of 306), 2004-05 (300 of 380) |
| I2 | – | 2001-02 (332 of 380), 2002-03 (159 of 380), 2003-04 (328 of 552), 2004-05 (94 of 462) |
| D1 | – | 2002-03 (290 of 306), 2003-04 (194 of 306) |
| D2 | – | 2002-03 (143 of 306), 2003-04 (15 of 306), 2004-05 (271 of 306) |
| F1 | – | 2002-03 (191 of 380), 2003-04 (223 of 380) |
| F2 | – | 2001-02 (351 of 380), 2002-03 (159 of 380), 2003-04 (15 of 380), 2007-08 (348 of 380) |
| T1 | 2009-10 | 2002-03 (130 of 306), 2006-07 (290 of 306), 2024-25 (314 of 342) |
| N1 | – | 2002-03 (130 of 306), 2004-05 (226 of 306), 2007-08 (274 of 306) |
| P1 | 2011-12 | 2002-03 (98 of 306), 2003-04 (290 of 306), 2007-08 (208 of 240) |
| B1 | – | 2002-03 (111 of 272), 2004-05 (162 of 306) |
| G1 | 2011-12, 2022-23, 2023-24 | 2024-25 (156 of 240), 2025-26 (236 of 240) |
| SC0 | – | 2002-03 (175 of 228), 2003-04 (111 of 228), 2004-05 (127 of 228), 2024-25 (200 of 228) |
| SC1 | – | 2002-03 (79 of 180), 2004-05 (164 of 180), 2024-25 (159 of 180) |
| SC2 | – | 2002-03 (79 of 180), 2024-25 (164 of 180) |
| SC3 | – | 2002-03 (79 of 180), 2003-04 (111 of 180), 2004-05 (164 of 180), 2024-25 (169 of 180) |

Together these partial seasons lack 7,267 matches, on top of the seasons that are missing altogether.

## Columns of `Matches.csv`

| Columns | Meaning |
|---|---|
| `Division`, `MatchDate`, `MatchTime` | Division code, date (see defect 1) and kick-off time as given by the source |
| `HomeTeam`, `AwayTeam` | Club names |
| `FTHome`, `FTAway`, `FTResult` | Full-time goals and result (H, D, A) |
| `HTHome`, `HTAway`, `HTResult` | Half-time goals and result |
| `HomeShots`, `AwayShots`, `HomeTarget`, `AwayTarget` | Shots and shots on target |
| `HomeFouls`, `AwayFouls`, `HomeCorners`, `AwayCorners` | Fouls and corners |
| `HomeYellow`, `AwayYellow`, `HomeRed`, `AwayRed` | Cards |
| `OddHome`, `OddDraw`, `OddAway` | Bet365 1X2 odds |
| `MaxHome`, `MaxDraw`, `MaxAway` | Highest 1X2 odds among the bookmakers covered |
| `Over25`, `Under25`, `MaxOver25`, `MaxUnder25` | Total goals 2.5 odds |
| `HandiSize`, `HandiHome`, `HandiAway` | Asian handicap line for the home team and its odds |
| `C_LTH`, `C_LTA`, `C_VHD`, `C_VAD`, `C_HTB`, `C_PHB` | Match-style cluster probabilities from the compiler's model |
