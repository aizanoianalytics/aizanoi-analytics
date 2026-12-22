// Arena files on disk: rounds and predictions are written once and chained in a
// ledger, so that a later change to any of them is detectable.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fault, scoreRound, standings } from '../../../frontend/analytics/football/lab/arena.js';

export const sha256 = (text) => createHash('sha256').update(text).digest('hex');
const START = '0'.repeat(64);
const text = (value) => `${JSON.stringify(value, null, 1)}\n`;
const seal = ({ file, sha, at, previous }) => sha256(`${previous}|${file}|${sha}|${at}`);

export class Store {
  constructor(dir) { this.dir = dir; }

  path(file) { return path.join(this.dir, file); }

  has(file) { return existsSync(this.path(file)); }

  read(file, fallback) { return this.has(file) || fallback === undefined ? JSON.parse(readFileSync(this.path(file), 'utf8')) : fallback; }

  /** Files that may change: results, the ledger itself and the index made from the rest. */
  write(file, value) { mkdirSync(path.dirname(this.path(file)), { recursive: true }); writeFileSync(this.path(file), text(value)); }

  /** Files that never change after this call. */
  seal(file, value, at) {
    if (this.has(file)) throw new Error(`${file} is already recorded and cannot be replaced.`);
    this.write(file, value);
    const ledger = this.read('ledger.json', []);
    const entry = { file, sha: sha256(text(value)), at, previous: ledger.at(-1)?.seal ?? START };
    this.write('ledger.json', [...ledger, { ...entry, seal: seal(entry) }]);
  }

  rounds() { return existsSync(this.path('rounds')) ? readdirSync(this.path('rounds')).sort() : []; }

  sheets(id) { const dir = this.path(`rounds/${id}/p`); return existsSync(dir) ? readdirSync(dir).sort().map((name) => this.read(`rounds/${id}/p/${name}`)) : []; }

  /** The page's index: rounds and standings, computed from the sealed files and the results. */
  index() {
    const rounds = this.rounds().map((id) => {
      const round = this.read(`rounds/${id}/round.json`);
      const results = this.read(`rounds/${id}/results.json`, {});
      const sheets = this.sheets(id);
      return { round, results, sheets, lines: scoreRound(round, sheets, results) };
    });
    const tidy = (board) => board.map((line) => ({ ...line, rps: Number(line.rps.toFixed(4)), log: Number(line.log.toFixed(4)), hits: Number(line.hits.toFixed(4)), skill: line.skill === null ? null : Number(line.skill.toFixed(4)) }));
    const board = (kind) => tidy(standings(rounds.filter((item) => item.round.kind === kind).flatMap((item) => item.lines)));
    return {
      rounds: rounds.map(({ round, results, sheets }) => ({
        id: round.id, kind: round.kind, title: round.title, from: round.matches[0].kickoff, to: round.matches.at(-1).kickoff,
        matches: round.matches.length, played: Object.values(results).filter(Array.isArray).length, void: Object.values(results).filter((item) => item === 'void').length, entrants: sheets.map((sheet) => sheet.entrant),
      })),
      live: board('live'), replay: board('replay'),
    };
  }

  /** Everything that is wrong with the stored files. An empty list means the record is intact. */
  problems() {
    const out = [];
    const ledger = this.read('ledger.json', []);
    const entrants = new Set(this.read('entrants.json').entrants.map((item) => item.id));
    let previous = START;
    for (const entry of ledger) {
      if (entry.previous !== previous || entry.seal !== seal(entry)) out.push(`ledger entry for ${entry.file} does not follow the one before it`);
      previous = entry.seal;
      if (!this.has(entry.file)) out.push(`${entry.file} is in the ledger but missing`);
      else if (sha256(readFileSync(this.path(entry.file), 'utf8')) !== entry.sha) out.push(`${entry.file} was changed after it was recorded`);
    }
    const sealed = new Map(ledger.map((entry) => [entry.file, entry.at]));
    if (sealed.size !== ledger.length) out.push('the ledger lists a file twice');
    for (const id of this.rounds()) {
      const file = `rounds/${id}/round.json`;
      if (!sealed.has(file)) out.push(`${file} is not in the ledger`);
      const round = this.read(file);
      const known = new Set(round.matches.map((match) => match.id));
      const first = Math.min(...round.matches.map((match) => Date.parse(match.kickoff)));
      if (round.kind === 'live' && Date.parse(round.openedAt) >= first) out.push(`${id} was opened after its first kick-off`);
      for (const sheet of this.sheets(id)) {
        const name = `rounds/${id}/p/${sheet.entrant}.json`;
        if (!sealed.has(name)) out.push(`${name} is not in the ledger`);
        else if (sealed.get(name) !== sheet.recordedAt) out.push(`${name} and the ledger disagree on the time`);
        if (!entrants.has(sheet.entrant)) out.push(`${sheet.entrant} is not a listed entrant`);
        if (sheet.prompt !== null && typeof sheet.web !== 'boolean') out.push(`${name} does not say whether web search was on`);
        for (const item of sheet.predictions) {
          if (!known.has(item.match)) out.push(`${name} forecasts an unknown match ${item.match}`);
          const wrong = fault(item);
          if (wrong) out.push(`${name}, ${item.match}: ${wrong}`);
        }
      }
      for (const match of Object.keys(this.read(`rounds/${id}/results.json`, {}))) if (!known.has(match)) out.push(`${id} has a result for an unknown match ${match}`);
    }
    if (this.has('index.json') && readFileSync(this.path('index.json'), 'utf8') !== text(this.index())) out.push('index.json is stale; run the arena check with --write');
    return out;
  }
}
