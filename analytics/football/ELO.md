# Our Elo ratings

Every club rating in the football centre is our own calculation. The only inputs are the league results in `data/raw/Matches.csv` and `data/updates/`, and the European cup results in `data/raw/europe.csv`. No rating from another site is read, stored or shown.

- Method and settings: `scripts/football/elo.mjs`
- Choice of settings and accuracy: `node scripts/football/study-elo.mjs` (about five seconds), `--tune` to search again (about two minutes)
- Published files: written by `node scripts/football/build-football.mjs`

## Step 1: clubs inside one country

Each country is one pool of clubs. After a match the home club gains `points × (result − expected)` and the away club loses about the same.

| Rule | Value |
|---|---|
| Expected score | `1 / (1 + 10^(−d / 400))`, where `d` is home rating − away rating + home advantage |
| Points at stake (K) | 12 |
| Big wins | K × (1 + ln goal difference) from two goals up |
| Home advantage | starts at 65 in each country and moves by 0.4 × (result − expected) after every match |
| New clubs | K is up to 2.5 times larger at first; the extra weight fades over about ten matches |
| Start of a season | each club keeps 85% of its distance from the average of the division it now plays in |
| Unknown club | enters 40 points below the average of its division |
| Years outside the data | the distance from an unknown club's rating shrinks by 0.85² for each missing year |
| First season of a country | every top-division club starts at 1,500; each division below starts 100 lower |
| Anchor | when a top division opens its season, the whole country is shifted so that its average is 1,500 |

Promoted and relegated clubs carry their rating with them, which links the divisions of one country. Awarded or voided results and matches without a score change nothing. Play-off guests from divisions outside the data have no rating.

So **1,500 is always the average club of the country's top division**, and a rating says how far a club stands from that. Ratings of two countries cannot be compared directly.

## Step 2: how far apart the countries are

League matches never meet across countries, so the gap has to come from European cup matches. `europe.csv` has 2,567 of them, score after 90 minutes, between clubs we rate:

| Competition | Seasons |
|---|---|
| Champions League | 2011–12 to 2025–26 |
| Europa League | 2020–21 to 2024–25, and 2025–26 qualifying |
| Conference League | 2021–22 to 2024–25, and 2025–26 qualifying |

They come from [openfootball/champions-league](https://github.com/openfootball/champions-league), commit `abfaedd`, public domain (CC0). To refresh, clone it and run `node scripts/football/import-europe.mjs <clone>`.

For any day, one level per country is fitted to the cup matches before that day: a logistic model on rating difference + home advantage (75) + difference of the two levels, with a normal prior of 150 points and with weights that halve every ten years. Level zero is the average of England, France, Germany, Italy and Spain, so on the European scale 1,500 is the average club of those five top divisions in every year.

A country is **placed** only with at least 30 cup matches in the last five years and a standard error of at most 60 points. There is no European ranking before five countries can be placed, which is 15 December 2012. Only top-division clubs of placed countries appear in it.

Treat it as an estimate. The clubs that play in Europe set the level, so the place of a mid-table club is less certain than that of a champion. On 1 September 2026 the 95% range is about ±29 points for England and ±65 for Türkiye.

## How well it predicts

The settings were chosen on seasons that start in 2005 to 2014. The numbers below are for seasons from 2015 on, which the search never saw, and each forecast uses only earlier matches. Lower log loss and RPS are better.

| 126,254 matches with odds | Log loss | RPS | Likeliest result came true |
|---|---|---|---|
| Past shares of home wins, draws and away wins in the league | 1.0728 | 0.2279 | 43.8% |
| **Our Elo** | **1.0196** | **0.2096** | **49.0%** |
| Bookmaker odds, margin removed | 1.0023 | 0.2042 | 50.3% |

| Süper Lig, 3,665 matches | Log loss | RPS | Likeliest result came true |
|---|---|---|---|
| Past shares | 1.0670 | 0.2272 | 45.3% |
| **Our Elo** | **0.9973** | **0.2034** | **52.0%** |
| Bookmaker odds | 0.9823 | 0.1986 | 53.0% |

The country step was chosen on cup matches to August 2020 and judged on the 1,646 later ones between two countries:

| Cup matches | Log loss | RPS | Likeliest result came true |
|---|---|---|---|
| Overall shares of the three results | 1.0544 | 0.2319 | 46.4% |
| League ratings without country levels | 1.0913 | 0.2413 | 44.1% |
| **With country levels** | **0.9852** | **0.2065** | **52.5%** |

The odds are better than the ratings on every measure. The ratings do not know about injuries, transfers, rest days or domestic cups, and a gap in the data makes the ratings after it less certain.

## Output format

All files are in `frontend/analytics/football/data/`. Clubs are identified by `slug`, countries by the codes in `index.json`, divisions by the football-data codes (`T1`, `E0`). A **snapshot** number counts the 1st and 15th of each month from 1 July 2000 (`snapToIso` and `isoToSnap` in `core.js`) and shows the ratings before that day's matches.

| File | Shape |
|---|---|
| `elo/current.json` | `through`: date of the newest match; `average`: 1500; `chances`: `{ spread, draw }`; `homeAdvantage`: `{ country: points }`; `levels`: `{ country: [level, standard error, placed 1 or 0] }`; `clubs`: `[slug, country, division, season, rating]` after the newest match |
| `elo/<year>.json` | `snaps`: snapshot numbers; `clubs`: `[slug, name, country, [[position in snaps, division], …]]`; `rows`: one array per club with a rating or `null` per snapshot |
| `elo/scale.json` | `from`: first snapshot of the European scale; `countries`: `{ country: [[level, standard error, cup matches in five years, placed], …] }`, one entry per snapshot from `from`, `null` when there is nothing |
| `elo/history.json` | `europe` and `countries[code]`, each with `leaders` `[slug, name, country, snapshots at number one]`, `peaks` `[slug, name, country, rating, snapshot]` and `yearly` `[snapshot, top five]` |
| `c/<slug>.json` | `elo`: `[[first snapshot, [ratings…]], …]`; each match row holds both ratings before kick-off |
| `m/<division>/<season>.json` | columns `eh` and `ea` (`COL` in `core.js`): both ratings before kick-off |

### Forecast one match

```js
import { chances } from '/analytics/football/core.js';
// Same country. For a neutral ground leave out the home advantage.
const difference = ratingHome - ratingAway + current.homeAdvantage[country];
const [home, draw, away] = chances(difference, current.chances);
```

For clubs of two placed countries add `levels[homeCountry][0] - levels[awayCountry][0]` and use 75 as the home advantage.

To compare seasons, use the ratings inside one country, or `rating + level` from the first European snapshot on. A 1,700 club in 2004 and one in 2024 stood equally far above their own leagues; that does not say which would win.
