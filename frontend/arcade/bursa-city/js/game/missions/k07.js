import { G } from '../../core/g.js';

export default {
  id: 'k07',
  title: 'Four Lines and a Whistle',
  char: 'kerem',
  chapter: 2,
  after: ['d04'],
  start: 'club',
  giver: 'oguz',
  reward: 4500,
  date: '2025-03-09',
  hour: 19,
  weather: 'fair',
  brief: 'Escort Yeşilova’s adult supporters to the five-a-side pitch and get them home without a scrap.',

  async run(m) {
    let oguz;
    if (!m.from) {
      await m.talk([
        ['oguz', 'Green and white. Some colours arrive at a place and some colours belong there.'],
        ['kerem', 'You\'ve brought four scarves. Which of them is going to direct traffic?'],
        ['oguz', 'Mehmet can direct traffic. He knows half the drivers.'],
        ['kerem', 'That\'s why he shouldn\'t direct traffic.'],
        ['baris', 'Your group\'s got a clip saying the visitors nicked the flag. The clip doesn\'t even show a flag.'],
        ['oguz', 'Then why isn\'t it here?'],
        ['baris', 'Because you left it in the warm at Rıfat\'s. He charged it for tea.'],
      ]);

      const group = [
        m.ped('oguz', 'club', {
          clip: 'wave',
        }),
        m.ped('m_fan', m.near('club', -1, 2), {
          name: 'Mehmet',
        }),
        m.ped('f_adult', m.near('club', 1, -3), {
          name: 'Pelin',
        }),
      ];
      oguz = group[0];
      m.objective('Keep the supporters together on the walk to the pitch.');
      const match = m.timer(500, 'The pitch gate closed at kick-off before the supporters reached it together.');
      for (const [place, text] of [
        ['teahouse', 'Collect the missing flag from Rıfat.'],
        ['park', 'Walk the group through the park.'],
        ['stadium_pitch', 'Bring the group to the five-a-side pitch.'],
      ]) {
        for (const fan of group) fan.follow(G.player);
        await m.goto(place, {
          r: 5,
          vehicle: false, text,
        });
        await Promise.all(group.map((fan, i) => {
          const spot = m.near(place, i + 1, 0);
          return fan.walkTo(spot.x, spot.z, { run: true });
        }));
      }
      if (group.some((fan) => fan.health <= 0)) {
        m.fail('Not all the supporters reached the pitch safely.');
      }
      match.stop();
      await m.talk([
        ['oguz', '\'The crowd is quiet; the heart has not agreed.\' I wrote that on the bus.'],
        ['kerem', 'Is that a chant?'],
        ['oguz', 'No. They\'d put the wrong line in the middle.'],
        ['baris', 'Also we\'d have to be quiet. That takes out a lot of the regulars.'],
      ]);
      m.checkpoint('half_time');
    } else {
      oguz = m.ped('oguz', m.near('stadium_pitch', 1, 0));
      m.ped('m_fan', m.near('stadium_pitch', 2, 0), { name: 'Mehmet' });
      m.ped('f_adult', m.near('stadium_pitch', 3, 0), { name: 'Pelin' });
    }

    await m.goto('stadium_pitch', {
      vehicle: false,
      text: 'Find the group for the half-time shootout.',
    });
    await m.talk([
      ['oguz', 'One goes in from you, one goes in from the visiting lot. Then nobody can say it was arranged.'],
      ['kerem', 'If one goes in from me we should inspect the ball.'],
      ['baris', 'I\'ll hold the flag. I\'m not holding anybody\'s coat.'],
    ]);

    m.objective('Take the supporters’ half-time penalties.');
    const shootout = await m.minigame('penalties', {
      stake: 0,
      difficulty: 1,
      opponent: 'The visitors',
    });
    if (shootout.won) {
      await m.talk([
        ['oguz', 'Remember him like this. Tomorrow he\'ll deny using either foot.'],
        ['kerem', 'I\'m considering denying it now.'],
      ]);
    } else {
      await m.talk([
        ['oguz', 'Good. We can all go home looking hard done by. It\'s traditional.'],
        ['kerem', 'I thought that one was going sideways until it actually went sideways.'],
      ]);
    }

    const flagBearer = oguz;
    flagBearer.follow(G.player);
    m.protect(flagBearer, 'Oğuz was separated from the group after the match.');
    m.objective('Walk Oğuz and the flag back to the club, away from the argument at the gate.');
    const home = m.timer(260, 'The club locked up before Oğuz returned with the flag.');
    await m.goto('park', {
      vehicle: false,
      text: 'Take the park path on foot with Oğuz.',
    });
    await m.goto('club', {
      vehicle: false,
      text: 'Bring the flag back to the clubhouse.',
    });
    const clubSpot = m.near('club', 2, 0);
    await flagBearer.walkTo(clubSpot.x, clubSpot.z, { run: true });
    home.stop();
    m.help('Press Interact to return the flag.');
    await m.until(() => G.input.hit('interact'));
    await m.talk([
      ['baris', 'Your funeral if they put the result on the flag.'],
      ['oguz', 'A flag is for belonging. A scoreboard is for people who need to be told they\'ve lost.'],
      ['kerem', 'I can read both perfectly well, cheers.'],
      ['baris', 'Good. I was going to lend you my scarf.'],
    ]);
  },
};
