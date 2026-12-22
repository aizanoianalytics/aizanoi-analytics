// The text that every AI entrant gets, short enough to copy on a phone, and the
// reader for the answers people paste back. The runner, the page and the tests
// share this file. A changed text is a new version: never edit a used one.
import { fold } from '../core.js';
import { LIMIT } from './arena.js';

export const PROMPT = 'v1';

const INTRO = {
  v1: `Forecast these football matches. They have not been played yet.
Give the chance in percent of a home win, a draw and an away win after 90 minutes. Use the facts below and what you know. Do not search the web and do not use betting odds.
Honest chances score best: a confident mistake costs a lot. No chance below 1 or above 98.

Answer with one line per match and nothing else, home first, each line adding up to 100:
1: 45 27 28`,
};

const club = (name, item) => `${name}: ${item.place === null ? 'no matches yet' : `place ${item.place}, ${item.points} pts, ${item.played} played, goals ${item.scored}-${item.conceded}, last five ${item.lastFive.map((text) => text.split(' ').slice(0, 2).join(' ')).join(', ')}`}`;

/** The full text for one round. Matches are numbered in kick-off order. */
export function promptText(round, leagueName) {
  const leagues = new Set(round.matches.map((match) => match.league));
  return `${INTRO[round.prompt]}\n\n${leagues.size === 1 ? `${leagueName(round.matches[0].league)}\n\n` : ''}${round.matches.map((match, at) => [
    `${at + 1}. ${match.home[1]} (home) v ${match.away[1]} (away), ${match.kickoff.slice(0, 10)}${leagues.size > 1 ? `, ${leagueName(match.league)}` : ''}`, club(match.home[1], match.facts.home), club(match.away[1], match.facts.away),
  ].join('\n')).join('\n\n')}\n`;
}

const YES = /^(?:on|yes|true|acik|var|evet)$/;
const NO = /^(?:off|no|false|kapali|yok|hayir)$/;

/**
 * Split a pasted text into answers. Each starts with a line such as
 *   Model: GPT-6.2 Sol | web: off
 * On and off may also be written yes/no or in Turkish (açık/kapalı, var/yok).
 */
export function splitAnswers(text) {
  const blocks = [];
  const stray = [];
  for (const line of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const head = line.replace(/[*_#`]/g, '').match(/^\s*model\s*:\s*(.*)$/i);
    if (head) {
      const [name, ...rest] = head[1].split('|').map((part) => part.trim());
      const web = rest.map((part) => part.match(/^web[^:]*:\s*(.+)$/i)?.[1]).find(Boolean);
      const said = web === undefined ? '' : fold(web);
      blocks.push({ model: name, web: YES.test(said) ? true : NO.test(said) ? false : null, lines: [] });
    } else if (blocks.length) blocks.at(-1).lines.push(line);
    else if (line.trim()) stray.push(line.trim());
  }
  return { blocks, stray };
}

const POINT = /\d+(?:\.\d+)?/g;
const COMMA = /\d+(?:,\d+)?/g;

/** Three numbers from the text after the match number, as shares of one, or a reason why not. */
function shares(rest) {
  let found = rest.match(POINT) ?? [];
  if (found.length === 6) found = (rest.match(COMMA) ?? []).map((text) => text.replace(',', '.')); // 45,5 27,0 27,5
  if (found.length !== 3) return { wrong: `has ${found.length} numbers instead of 3` };
  const words = [...rest.toLowerCase().matchAll(/\b(home|draw|away)\b/g)].map((match) => match[1]);
  if (words.length && words.join() !== 'home,draw,away') return { wrong: 'names the results in another order' };
  const values = found.map(Number);
  const total = values.reduce((sum, value) => sum + value, 0);
  const unit = Math.abs(total - 100) <= LIMIT.sum * 100 + 1e-9 ? 100 : Math.abs(total - 1) <= LIMIT.sum + 1e-9 ? 1 : null;
  if (!unit) return { wrong: `adds up to ${Number(total.toFixed(2))}, not 100` };
  const [home, draw, away] = values.map((value) => Number((value / unit).toFixed(4)));
  if ([home, draw, away].some((value) => value < LIMIT.low || value > LIMIT.high)) return { wrong: 'has a chance below 1 or above 98' };
  return { chance: { home, draw, away } };
}

/**
 * Read one pasted answer. Extra words, bold marks, bullets, tables and club
 * names are fine. Nothing is guessed: a line that cannot be read, a match given
 * twice with different numbers or club names under the wrong number is reported.
 * Returns { predictions, missing: [numbers], wrong: [text] }.
 */
export function readAnswer(round, lines) {
  const names = round.matches.map((match) => [match.home[1], match.away[1]].map(fold));
  const known = [...new Set(names.flat())].sort((a, b) => b.length - a.length);
  const given = new Map();
  const wrong = [];
  const bad = new Set();
  for (const line of lines) {
    const plain = line.replace(/[*_`#]/g, '').replace(/^[\s|>•-]+/, '');
    const head = plain.match(/^(?:match\s*)?(\d{1,2})\s*(?:[.):|\t–-]|\s(?=\D|\d))\s*(.*)$/i);
    if (!head || !/\d/.test(head[2])) continue;
    const number = Number(head[1]);
    // Club names can hold digits (Schalke 04), so they go before the numbers are read.
    let folded = ` ${fold(head[2])} `;
    const seen = known.filter((name) => { if (!folded.includes(` ${name} `)) return false; folded = folded.replace(` ${name} `, ' '); return true; });
    let rest = head[2];
    if (seen.length) for (const match of round.matches) for (const [, name] of [match.home, match.away]) rest = rest.replace(new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'giu'), ' ');
    if (number < 1 || number > round.matches.length) { wrong.push(`Line “${plain.trim().slice(0, 60)}”: there is no match ${number}.`); continue; }
    if (seen.some((name) => !names[number - 1].includes(name))) { wrong.push(`Match ${number}: the clubs belong to another match.`); bad.add(number); continue; }
    const { chance, wrong: why } = shares(rest);
    if (why) { wrong.push(`Match ${number}: ${why}.`); bad.add(number); continue; }
    const before = given.get(number);
    if (before && JSON.stringify(before) !== JSON.stringify(chance)) { wrong.push(`Match ${number}: given twice with different numbers.`); bad.add(number); continue; }
    given.set(number, chance);
  }
  for (const number of bad) given.delete(number);
  return {
    predictions: [...given].sort((a, b) => a[0] - b[0]).map(([number, chance]) => ({ match: round.matches[number - 1].id, ...chance })),
    missing: round.matches.flatMap((_, at) => (given.has(at + 1) || bad.has(at + 1) ? [] : [at + 1])), wrong,
  };
}
