import { G } from '../../core/g.js';

function flyingTiles(fromLeft) {
  const tile = G.ui.layer('lodos-tile');
  Object.assign(tile.style, {
    position: 'fixed',
    inset: 'auto',
    left: fromLeft ? '3vw' : '90vw',
    top: '22vh',
    width: '30px',
    height: '18px',
    pointerEvents: 'none',
    backgroundColor: '#a76148',
    clipPath: 'polygon(0 15%, 91% 0, 100% 78%, 14% 100%)',
  });
  const drift = fromLeft ? 1 : -1;
  const flight = tile.animate([
    { transform: 'translate(0, 0) rotate(0deg)', opacity: 0 },
    { transform: `translate(${24 * drift}vw, 9vh) rotate(110deg)`, opacity: 0.85 },
    { transform: `translate(${88 * drift}vw, 36vh) rotate(380deg)`, opacity: 0 },
  ], { duration: 760, easing: 'ease-in' });
  const clear = () => tile.remove();
  flight.finished.then(clear, clear);
}

export default {
  id: 'd04',
  title: 'The Roof Changes Its Mind',
  char: 'defne',
  chapter: 2,
  after: ['k06'],
  start: 'mosque',
  giver: 'nermin',
  reward: 4375,
  date: '2025-02-07',
  hour: 15,
  weather: 'lodos',
  brief: 'Cross the lodos in short sheltered stages and document the roof damage before the street closes.',

  async run(m) {
    if (!m.from) {
      await m.talk([
        ['nermin', 'The group says stay inside. I would, if the lodos agreed to stay outside.'],
        ['defne', 'Anything coming off the roof?'],
        ['nermin', 'A tile, a piece of gutter, two notices about not putting anything on the roof.'],
        ['defne', 'Did the tile have a block number?'],
        ['nermin', 'No. Go and ask it. It went towards the park.'],
      ]);

      m.objective('Mark the tile-damaged frontage from sheltered observation points.');
      const stations = [
        { place: 'dome_square', seconds: 75, line: 'There goes another one. Stay back from the corner.' },
        { place: 'mosque', seconds: 65, line: 'Wait under the courtyard edge. The roof is still shedding.' },
        { place: 'grocer', seconds: 70, line: 'I just saw a tile cross one whole shop sign.' },
      ];
      for (const { place, seconds, line } of stations) {
        await m.say('nermin', line);
        flyingTiles(seconds % 2 === 0);
        G.cam?.shake?.(0.2, 1.2);
        await m.wait(0.85);
        const gust = m.timer(seconds, 'Flying roof tiles cut off the route before Defne reached shelter.');
        await m.goto(place, {
          r: 4,
          vehicle: false,
          text: 'Cross to the marked shelter before the next gust.',
        });
        gust.stop();
        const tip = `Press ${m.key('camera')} to record the damaged frontage from shelter.`;
        m.objective(tip);
        m.help(tip);
        await m.until(() => G.input.hit('camera'));
      }
      await m.talk([
        ['defne', 'The tiles are new. The broken boards aren\'t.'],
        ['nermin', 'Cengiz paid for those tiles. He was very proud of being able to afford the colour.'],
        ['defne', 'He hasn\'t paid for whatever they were sitting on.'],
        ['nermin', 'That colour would have been invisible.'],
      ]);

      await m.goto('mosque', {
        vehicle: false,
        text: 'Regroup at the sheltered courtyard edge.',
      });
      m.checkpoint('under_the_dome');
    }

    const observer = m.ped('f_adult', m.near('mosque', 3, 3), {
      name: 'Building caretaker',
      clip: 'idle_fold',
    });
    m.protect(observer, 'The caretaker was lost before she could give her account.');
    await m.talk([
      ['defne', 'Which block did you see the tiles come from?'],
      ['nermin', 'She can tell you once you stop making her talk with her mouth full of dust.'],
      ['defne', 'All right. We\'ll take her to the teahouse first.'],
      ['rifat', 'Bring her round the side. The last one through the front door took the mat with him.'],
    ]);

    m.objective('Escort the caretaker between sheltered points, then get her account in writing.');
    const refuges = ['barber', 'grocer', 'teahouse'];
    for (const place of refuges) {
      const safe = m.place(place);
      await m.say('nermin', 'Wait for the tiles to pass. Now: next canopy.');
      flyingTiles(place !== 'barber');
      G.cam?.shake?.(0.15, 0.9);
      await m.wait(0.85);
      const clock = m.timer(125, 'The street shuttered before the caretaker reached the next refuge.');
      if (G.player) observer.follow(G.player);
      await m.goto(safe, {
        r: 4,
        vehicle: false,
        text: 'Lead the caretaker to the next covered point.',
      });
      await observer.walkTo(safe.x, safe.z, { run: true });
      clock.stop();
      await m.wait(1.2);
    }
    m.help('Press Interact to match her account to the photographs.');
    await m.until(() => G.input.hit('interact'));
    await m.talk([
      ['rifat', 'Was all this over one roof?'],
      ['defne', 'It was over the street shortly before we got here.'],
      ['nermin', 'Put it on record: I said to replace the boards in 2004.'],
      ['defne', 'Have you still got the minute? Don\'t send it to the group with her flat number on it.'],
      ['nermin', 'I knew where it was until somebody put a new cover on the cupboard.'],
      ['rifat', 'Pour her another one. It\'s the closest any of us will get to warmth for nothing.'],
    ]);
  },
};
