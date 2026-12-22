# Club football data notes

Checked against the source commit recorded in `data/source.json`.

## Provenance and reuse

- **Compiler:** Adam Gábor (`xgabora`), *Club Football Match Data*, MIT licence. The licence text is kept beside the files and the citation is in `data/source.json`.
- **Football-Data.co.uk:** results, match statistics and odds. Its disclaimer page describes the site as for informational purposes and states no reuse or redistribution licence for the data (checked 2026-12-22).
- **ClubElo:** Elo ratings through 1 June 2025. No reuse terms were found for its data (checked 2026-12-22).

The MIT grant is the compiler's own. It cannot by itself license what the two origin sites may hold, so credit all three wherever the data is shown and treat commercial reuse as an open question.

## Coverage

Real match dates after the date correction described below.

| Group | Divisions | From | To | Shots, corners, fouls, cards |
|---|---|---|---|---|
| Main leagues | 22 in 11 countries: B1, D1–D2, E0–E3, EC, F1–F2, G1, I1–I2, N1, P1, SC0–SC3, SP1–SP2, T1 | 2000–2001 (EC 2011, G1 2005) | 29 August – 3 September 2026 | From 2000–01 in England, Scotland and Germany, 2005–06 in the top flights of Spain and Italy, 2006–07 in France and August 2017 elsewhere, T1 included; several of them with gaps |
| Extra leagues | 16: ARG, AUT, BRA, CHN, DEN, FIN, IRL, JAP, MEX, NOR, POL, ROM, RUS, SUI, SWE, USA | 2012 (CHN 2014) | 29 September – 18 October 2024 | None |

There are no players, scorers, line-ups, transfers, domestic cups or European matches.

## Defects to handle

1. **Day and month are swapped in the 16 extra leagues whenever the day is 12 or lower.** `2016-11-12` for Chapecoense v Atlético-MG is really 11 December 2016. In these leagues only 43% of the affected rows fall between Friday and Sunday as written; swapped, 78% do, the same as the rows that cannot be affected. The raw maximum date, 8 December 2024, is therefore 12 August 2024, and the last real match is on 18 October 2024. The 22 main leagues are not affected.
2. **Pre-match Elo and form are wrong for those rows.** `HomeElo`, `AwayElo` and the `Form*` columns were joined on the swapped dates, so recompute them from the corrected dates.
3. **Elo after 1 June 2025 is not ClubElo.** The compiler continued the ratings from the league results in this dataset only. European matches are not in it, and 420 clubs that had already dropped out of the ratings return with their last old value and never move.
4. **Club names vary.** Examples: `Nottm Forest` / `Nott'm Forest`, `MGladbach` / `M'gladbach`, `Preussen Munster` / `Preußen Münster`, and a trailing space on `Ajax ` and eight others. Elo names also differ from match names in some countries (`Goeteborg` / `Goteborg`, `Ankaraguecue` / `Ankaragucu`).
5. **Some seasons are incomplete.** Süper Lig 2002–03 has 130 of 306 matches and 2006–07 has 290. Greece has no 2022–23 or 2023–24 season. Check match counts before showing a final table.
6. **Four matches have no result:** Niki Volos v OFI (2015-05-10), Chapecoense v Atlético-MG (2016), Panathinaikos v Olympiakos (2019-03-17) and Bastia v Red Star (2025-12-05).
7. **A few values are impossible**, such as 145 home fouls, 9 away red cards, a handicap of −99.9 and odds of 0. Treat them as missing.
8. **Each file has one blank line in the middle**, and `King's Lynn` carries a control character (U+0092) in place of its apostrophe.
9. **Blank means missing, never zero.** The six `C_*` cluster columns are the compiler's model output and are blank for the newest 8,301 rows.

## Columns of `Matches.csv`

| Columns | Meaning |
|---|---|
| `Division`, `MatchDate`, `MatchTime` | Division code, date (see defect 1) and kick-off time as given by the source |
| `HomeTeam`, `AwayTeam` | Club names |
| `HomeElo`, `AwayElo` | Pre-match Elo |
| `Form3Home`, `Form5Home`, `Form3Away`, `Form5Away` | Points from the last 3 and 5 matches |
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

`EloRatings.csv` has `date`, `club`, `country` and `elo`.
