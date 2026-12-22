# Prediction Arena Runner

Scope: opens rounds, takes forecasts from files and scores them. It calls no model, needs no key and has no network access. The record it writes is public, in `frontend/analytics/football/arena/`.

- `arena.mjs` — commands. `store.mjs` — sealed files and the ledger.
- The text and the answer reader are in [`prompt.js`](../../../frontend/analytics/football/lab/prompt.js), shared with the round page.

## A week, by hand

One Süper Lig matchday is enough: nine matches, a text of about 3,000 characters, which any phone can copy.

```bash
# 1. After updating the match data, open the round. Our own entrants forecast at once.
node scripts/football/arena/arena.mjs open --id 2027-w03 --fixtures fixtures.csv --leagues T1 --until 2027-01-18 --title "Süper Lig, matchday 18"
# 2. Paste this text into a new chat of every model.
node scripts/football/arena/arena.mjs prompt --id 2027-w03
# 3. Put the answers in one text file, in the form below, and read it. Nothing is written yet.
node scripts/football/arena/arena.mjs paste --id 2027-w03 --file answers.txt
# 4. Seal the ready ones, then commit and push before the first kick-off.
node scripts/football/arena/arena.mjs paste --id 2027-w03 --file answers.txt --record
# 5. When the results are in the match data, score the round and commit.
node scripts/football/arena/arena.mjs settle --id 2027-w03
node scripts/football/arena/arena.mjs check
```

Each answer starts with a line that names the model as its app shows it, and says whether web search was on in that chat:

```text
Model: GPT-6.2 Sol | web: off
1: 45 27 28
2: 60 22 18

Model: Gemini 4 Neon | web: açık
1: 48 27 25
...
```

The reader accepts bold marks, bullets, tables, club names, percent signs and shares such as 0.45. It never guesses. It names every match that is missing, unreadable or given twice, and does not record that answer. Ask the model again, or add `--partial` to score the gaps as one third each. A new model name becomes a new entrant, so check the spelling in the report first.

`replay` makes a round from finished matches for testing; replays are never ranked with live rounds.

## Fixtures

`open` takes the columns `Div,Date,Time,HomeTeam,AwayTeam`, with optional `Zone` (otherwise UK time) and `B365H,B365D,B365A`. Football-Data.co.uk publishes such a file each week at `fixtures.csv`, for private use and not for data training products that use automated bots, scrapers or AI, so ask its owner first. A file written by hand from the league's own programme works too; add the odds later with `odds`, before kick-off.

`fixtures/2027-super-lig-17.csv` is ready for the first live round, 15 to 18 January 2027. Its times are the Turkish federation's, announced on 10 December 2026 and the same at beIN Sports (checked 2026-12-22). The cup matches of 12 to 14 January can still move it, so check it again on [the federation's page](https://www.tff.org/Default.aspx?pageID=198) before opening:

```bash
node scripts/football/arena/arena.mjs open --id 2027-super-lig-17 --fixtures scripts/football/arena/fixtures/2027-super-lig-17.csv --matchday 17 --title "Süper Lig, matchday 17"
```

Open it on 13 January: by then the cup draw has settled the dates and the bookmakers' prices are out. No league match is played before it, so the standings in the text stay as they were on 21 December 2026.

`--matchday` lets a round open after a winter break, but only when nearly every earlier result is in the match data.

## Rules

- `round.json` and every file in `p/` are written once. The ledger chains their SHA-256 sums, so `check` fails when one is edited, removed or reordered.
- The times are this machine's clock. The public proof is the push on GitHub, so push before kick-off.
- A changed text is a new version in `prompt.js`. Never edit a used one.
- Forecasts after a match's kick-off are refused; missing ones score as one third each.
- A match played more than three days late, or awarded, is void for everyone.
- Never invent, repair or round an AI model's answer. Record the model name and the web setting as the person who ran the chat states them.
- Record odds as data only: no tips, stakes or links to bookmakers.
