// Opening sentences, built from data. Pure functions: no DOM, no network.
// Each returns { title, say }: `title` is one sentence that must hold for the rows it was given,
// `say` is a list of text and marked names ({ hot } is the subject of the chart, { own } its rival).
// When no rule fits, the title is a plain name. Never add a sentence that no rule checks.

const NO_ARTICLE = /^(La Liga|Serie [AB]|Ligue [12]|League (One|Two)|Liga MX|Scottish|Austrian|Romanian|Major League Soccer|Brasileirão|Ekstraklasa|Allsvenskan|Eliteserien|Veikkausliiga)/;
/** "the Süper Lig", but "La Liga". */
export const the = (league) => (NO_ARTICLE.test(league) ? league : `the ${league}`);

export const amount = (count, one, many = `${one}s`) => `${count.toLocaleString('en-GB')} ${count === 1 ? one : many}`;
export const points = (count) => amount(count, 'point');
export const names = (list) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`);
const possessive = (name) => (name.endsWith('s') ? `${name}’` : `${name}’s`);
const capital = (text) => text[0].toUpperCase() + text.slice(1);

/**
 * One league season. `lines` is the computed table with names: [{ name, p, w, l, pts }], best first.
 * state: full, short (stopped early), partial (matches missing), open or cut (still to be played).
 * `note` says why the official order can differ, so no place is claimed when it is set.
 */
export function seasonLead({ state, have, expected, date, lines, note = null }) {
  const [first, second, third] = lines;
  if (!first) return { title: 'No results here yet', say: ['The source lists this season without a single result.'] };
  if (state === 'partial') return { title: `${have.toLocaleString('en-GB')} of ${amount(expected, 'match', 'matches')} are in the data`, say: ['With matches missing, no winner is named here. The chart adds up the matches we have, so every total can be too low.'] };
  if (!second) return { title: `${first.name} have ${points(first.pts)}`, say: [`Results to ${date}.`] };
  const level = lines.filter((line) => line.pts === first.pts);
  const gap = first.pts - second.pts;
  const top = { hot: first.name };
  const running = state === 'open' || state === 'cut';
  if (running) {
    const sums = level.length > 1 ? ['Each club sits at its points total. The clubs at the top are still sorted by goal difference.'] : [top, ` had ${points(first.pts)} from ${amount(first.p, 'match', 'matches')} and `, { own: second.name }, ` had ${second.pts} from ${second.p}.`];
    const rest = state === 'open' ? ` The season goes on after ${date}, where our results stop.` : ` The source stops for this league on ${date}, during the season.`;
    if (level.length > 3) return { title: `${level.length} clubs were level at the top on ${date}`, say: [...sums, rest] };
    if (level.length > 1) return { title: `${names(level.map((line) => line.name))} were level on ${points(first.pts)} on ${date}`, say: [...sums, rest] };
    return { title: note ? `${first.name} had the most points on ${date}, ${gap} more than ${second.name}` : `${first.name} led by ${points(gap)} on ${date}`, say: [...sums, rest] };
  }
  if (state === 'short') {
    const say = ['The season was cut short, so clubs may have played different numbers of matches. The official order may use points per match.'];
    return level.length > 1 ? { title: `${names(level.map((line) => line.name))} were level on ${points(first.pts)} when it stopped`, say } : { title: `${first.name} were ${points(gap)} ahead when it stopped`, say };
  }
  const tail = third && second.pts > third.pts ? `; the next club was ${points(second.pts - third.pts)} behind second.` : '.';
  const say = ['Each club sits at its points total, so the gaps are real. ', top, ` took ${points(first.pts)} and `, { own: second.name }, ` ${second.pts}${tail}`];
  if (level.length > 1) return { title: `${names(level.map((line) => line.name))} finished level on ${points(first.pts)}`, say };
  if (note) return { title: `${first.name} took the most points, ${gap} more than ${second.name}`, say };
  if (first.l === 0) return { title: `${first.name} did not lose a single match`, say };
  if (second.pts / second.p >= 2.4 && second.pts > (third?.pts ?? 0)) return { title: `${second.name} took ${points(second.pts)} and came second`, say };
  return { title: `${first.name} finished ${points(gap)} ahead of ${second.name}`, say };
}

/**
 * Ratings inside one country, or on the European scale. `rows` is ranked: [{ name, value }] with rounded
 * values. `latest` is false for a date in the past.
 */
export function ratingsLead({ rows, place, date, latest, estimated = false }) {
  const [first, second, third] = rows;
  const title = (text) => (estimated ? `By our estimate, ${text}` : text);
  if (!first) return { title: `No club in ${place} had a rating`, say: [`There is no rating for ${date}.`] };
  const [are, lead, stand] = latest ? ['are', 'lead', 'stand'] : ['were', 'led', 'stood'];
  if (!second) return { title: title(`${first.name} ${are} the only rated club in ${place}`), say: [`Rating on ${date}.`] };
  const gap = first.value - second.value;
  const next = third ? second.value - third.value : 0;
  const say = [{ hot: first.name }, ` and `, { own: second.name }, gap ? ` ${are} ${points(gap)} apart` : ` ${are} level`, third ? `. The next club, ${third.name}, ${latest ? 'is' : 'was'} ${next ? `${points(next)} behind them` : `level with ${second.name}`}.` : '.', ` Ratings on ${date}.`];
  if (third && next >= 50 && next >= gap * 2) return { title: title(`${first.name} and ${second.name} ${stand} clear of the rest in ${place}`), say };
  if (gap < 10) return { title: title(`${first.name} and ${second.name} ${are} almost level at the top in ${place}`), say };
  return { title: title(`${first.name} ${lead} ${place} by ${points(gap)}`), say };
}

/**
 * One club. `seasons`: [{ season, pos, top, complete }] oldest first, where `top` marks the top division
 * and `complete` a season with every match. `summed` is true where play-offs or groups decide the title. `rating`: { value, date, latest, peak, peakDate, rank, of }.
 */
export function clubLead({ name, country, seasons, rating, matches, summed = false }) {
  const did = summed ? 'had the most points' : 'came first';
  const complete = seasons.filter((row) => row.top && row.complete);
  const firsts = complete.filter((row) => row.pos === 1);
  const say = [];
  if (rating) say.push(rating.value === rating.peak ? [{ hot: name }, ` ${rating.latest ? 'are' : 'were last'} rated ${rating.value.toLocaleString('en-GB')}, their highest here.`] : [{ hot: name }, ` ${rating.latest ? 'are' : 'were last'} rated ${rating.value.toLocaleString('en-GB')} on ${rating.date}. Their highest was ${rating.peak.toLocaleString('en-GB')} on ${rating.peakDate}.`]);
  if (firsts.length) say.push([` They ${did} in ${firsts.length} of the ${amount(complete.length, 'complete top-division season')} we have for them.`]);
  if (!rating) say.push([matches ? `${amount(matches, 'league match', 'league matches')} here, too few for a rating.` : 'No league match with a result here.']);
  const title = () => {
    if (!seasons.length) return name;
    const last = seasons.at(-1);
    const ended = rating ? !rating.latest : false;
    if (seasons.length === 1) return `${name} have one season here, ${last.label}`;
    if (ended) return `${name} last appear here in ${last.label}`;
    if (!rating) return `${name} in ${amount(seasons.length, 'season')}`;
    if (rating.value === rating.peak) return `${name} have never been rated higher`;
    if (rating.rank === 1) return `${name} are the highest-rated club in ${country}`;
    if (firsts.length >= 3) return `${name} ${did} in ${firsts.length} of ${complete.length} complete seasons`;
    if (rating.peak - rating.value >= 150) return `${name} are ${points(rating.peak - rating.value)} below their peak`;
    return rating.rank ? `${name} are rated ${ordinal(rating.rank)} of ${rating.of} in ${country}` : name;
  };
  return { title: title(), say: say.flat() };
}

export const ordinal = (value) => `${value}${value % 100 > 10 && value % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][value % 10] ?? 'th'}`;

/**
 * One match. `half`: [home, away] or null; `chance`: { home, draw, away } or null; `target`: shots on
 * target or null; `neutral` when the ground is uncertain (play-offs).
 */
export function matchLead({ home, away, score, half = null, chance = null, target = null, awarded = false, neutral = false }) {
  if (!score) return `${home} v ${away} has no result here`;
  if (awarded) return 'This result looks awarded, not played';
  const margin = Math.abs(score[0] - score[1]);
  if (!margin) {
    if (!score[0]) return `${home} and ${away} drew without a goal`;
    if (chance && Math.max(chance.home, chance.away) >= 0.65) { const [strong, weak] = chance.home > chance.away ? [home, away] : [away, home]; return `${weak} held ${strong} to a draw`; }
    return `${home} and ${away} shared ${score[0] * 2} goals`;
  }
  const side = score[0] > score[1] ? 0 : 1;
  const [winner, loser] = side ? [away, home] : [home, away];
  const price = chance && (side ? chance.away : chance.home);
  if (price !== null && price < 0.2) return `${winner} won a match the odds gave them ${Math.max(1, Math.round(price * 100))}% to win`;
  if (half && half[side] < half[1 - side]) return `${winner} came from behind to beat ${loser}`;
  if (margin >= 4) return `${winner} beat ${loser} by ${margin} goals`;
  if (target && target[1 - side] - target[side] >= 3) return `${winner} won with fewer shots on target`;
  if (margin === 1) return `A single goal separated ${home} and ${away}`;
  if (neutral) return `${winner} beat ${loser} by ${margin} goals`;
  return side ? `${winner} won away at ${loser}` : `${winner} beat ${loser} at home`;
}

/** A season the source has nothing for. */
export const missingLead = (season, league) => ({ title: `There are no results for ${season}`, say: [`The source has nothing for ${the(league)} in this season. We leave the gap rather than fill it.`] });

/** Running difference in wins (first minus second) after each meeting with a result: [{ lead, day }]. */
export function leadPath(games) {
  let lead = 0;
  return games.filter((game) => game.scored != null).map((game) => ({ ...game, lead: lead += Math.sign(game.scored - game.conceded) }));
}

/** Two clubs. `path` comes from leadPath; `holes` is true when a meeting may be missing from the data. */
export function pairLead({ first, second, path, holes = false }) {
  const count = (test) => path.filter((game) => test(game.scored - game.conceded)).length;
  const [won, drawn, lost] = [count((x) => x > 0), count((x) => x === 0), count((x) => x < 0)];
  if (!path.length) return { title: `${first} and ${second} have no league meeting here`, say: ['They never met in a league match in this data.'], won, drawn, lost };
  const here = (text) => (holes ? `In our data, ${text}` : capital(text));
  const say = ['Counted as wins ahead, meeting by meeting. ', { hot: first }, ` won ${won}, `, { own: second }, ` won ${lost}, and ${drawn} ${drawn === 1 ? 'was' : 'were'} drawn.`];
  const last = path.at(-1).lead;
  const leader = last > 0 ? first : second;
  const now = Math.abs(last);
  // The largest lead the present leader ever had, since the last time the other club was ahead or level.
  const best = Math.max(...path.map((game) => (last > 0 ? game.lead : -game.lead)));
  const title = () => {
    if (path.length < 3) return here(`${first} and ${second} have met ${path.length === 1 ? 'once' : 'twice'} in the league`);
    if (!last) return here(won ? `${first} and ${second} have ${amount(won, 'win')} each` : `every league match between ${first} and ${second} was drawn`);
    if (best - now >= 3) return here(`${possessive(leader)} lead is down from ${amount(best, 'win')} to ${now}`);
    if (best === now && now >= 3) return here(`${leader} have never been further ahead than now, by ${amount(now, 'win')}`);
    return here(`${leader} are ${amount(now, 'win')} ahead of ${leader === first ? second : first}`);
  };
  return { title: title(), say, won, drawn, lost };
}

/** Three or four clubs, or two without a meeting: `rows` holds present ratings on one shared scale, or null. */
export function groupLead({ clubs, rows, estimated = false }) {
  const plain = `${names(clubs)} side by side`;
  if (!rows || rows.length !== clubs.length || rows.length < 2) return plain;
  const [first, second] = rows.toSorted((p, q) => q.value - p.value);
  if (first.value - second.value < (estimated ? 60 : 1)) return plain;
  return `${first.name} are rated highest of the ${['two', 'three', 'four'][rows.length - 2]}`;
}

/** Largest move between two dates. */
export function moversLead({ rises, falls }) {
  const [up, down] = [rises[0], falls[0]];
  if (!up || !down) return 'Who rose and who fell';
  if (up.move >= -down.move) return up.move > 0 ? `${up.name} gained the most, ${points(up.move)}` : 'No club gained a point';
  return `${down.name} lost the most, ${points(-down.move)}`;
}

/** Countries ranked by level: [{ name, level, error }]. Claims an order only when the ranges are apart. */
export function countriesLead(rows) {
  const [first, second] = rows;
  if (!first || !second) return 'Country strength';
  if (first.level - 1.96 * first.error > second.level + 1.96 * second.error) return `${first.name} has the strongest top division`;
  const close = rows.filter((row) => row.level + 1.96 * row.error >= first.level - 1.96 * first.error).length;
  return `${first.name} ranks first, but ${close - 1 === 1 ? `${second.name} is` : `${close - 1} countries are`} too close to call`;
}

/** Time at number one: [{ name, dates }], best first, out of `total` dates. */
export function historyLead({ leaders, total, estimated = false }) {
  const [first, second] = leaders;
  if (!first) return 'Too few seasons for records';
  if (second && second.dates === first.dates) return `${first.name} and ${second.name} share the longest time at number one`;
  const share = `${first.name} were number one on ${first.dates.toLocaleString('en-GB')} of ${total.toLocaleString('en-GB')} dates`;
  return estimated ? `By our estimate, ${share}` : share;
}

/** One measure across leagues: series of { name, points: [[year, value|null]] }; `text` prints a value. */
export function trendLead({ label, series, text }) {
  const known = series.map(({ name, points: list }) => ({ name, list: list.filter(([, value]) => value !== null) })).filter((item) => item.list.length);
  if (!known.length) return `${label}: no data for this choice`;
  if (known.length === 1) {
    const [{ name, list }] = known;
    const [from, to] = [list[0], list.at(-1)];
    if (from[0] === to[0]) return `${label} in ${the(name)}: ${text(to[1])}`;
    if (text(from[1]) === text(to[1])) return `${label} in ${the(name)}: ${text(to[1])}, as in ${from[0]}`;
    return `${label} in ${the(name)}: ${to[1] > from[1] ? 'up' : 'down'} from ${text(from[1])} to ${text(to[1])}`;
  }
  const years = new Set(known.flatMap(({ list }) => list.map(([year]) => year)));
  const year = [...years].sort((p, q) => q - p).find((key) => known.every(({ list }) => list.some(([at]) => at === key)));
  if (year === undefined) return `${label}, league by league`;
  const ranked = known.map(({ name, list }) => ({ name, value: list.find(([at]) => at === year)[1] })).sort((p, q) => q.value - p.value);
  if (text(ranked[0].value) === text(ranked[1].value)) return `${label}: ${names(ranked.filter((item) => text(item.value) === text(ranked[0].value)).map((item) => item.name))} were level in ${year}`;
  return `${label}: ${ranked[0].name} was highest in ${year}, at ${text(ranked[0].value)}`;
}
