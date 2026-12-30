import { G } from '../../core/g.js';

export default {
  id: 'k02',
  title: 'Three Debts, Two Mirrors',
  char: 'kerem',
  chapter: 1,
  after: ['k01'],
  start: 'depot',
  giver: 'zafer',
  reward: 4500,
  date: '2024-05-18',
  hour: 7.25,
  weather: 'overcast',
  brief: 'Cover Zafer’s morning minibus shift and bring back a fare tin that adds up.',

  async run(m) {
    if (!m.from) {
      await m.talk([
        ['zafer', 'Two mirrors. Left is traffic. Right is people who think they\'re traffic.'],
        ['kerem', 'Whose name goes in the drivers’ group?'],
        ['zafer', 'You can spell mine. That puts you ahead of the last relief driver.'],
        ['kerem', 'I can also spell \'overdue\'. All three of yours have it.'],
        ['zafer', 'Those are different sorts of money. This tin is exact change and optimism.'],
        ['kerem', 'Does optimism go in the small side?'],
        ['zafer', 'Optimism makes its own change.'],
      ]);

      const bus = m.car('minibus', m.road('depot'), {
        color: '#e5ecee',
      });
      await m.enter(bus);
      const first = m.timer(1300, 'The first two stops were left waiting beyond the morning shift window.');
      const morning = [
        ['old_market', 'Pick up the first passengers by the old market site.'],
        ['station_ata', 'Set down the station passengers before the turnaround.'],
      ];
      for (const [place, text] of morning) {
        await m.goto(m.road(place), {
          vehicle: bus,
          r: 8, text,
        });
        await m.until(() => Math.abs(bus.speed) < 0.65);
        if (place !== 'old_market') first.stop();
        await m.wait(2);
        if (place === 'old_market') {
          await m.talk([
            ['nermin', 'I put the folded trolley under my seat. If anyone calls it a pushchair, charge it a fare.'],
            ['kerem', 'Usual stop?'],
            ['nermin', 'I\'ve been taking this bus since there was nothing at the end of it.'],
            ['kerem', 'That\'s still one of the advertised features.'],
          ]);
        } else {
          await m.talk([
            ['defne', 'Here will do. Wait; that man in the back keeps asking for the cooperative stop.'],
            ['kerem', 'Which cooperative?'],
            ['defne', 'He asked for blocks built before 1995. Either he works in property or he\'s lost a very old dog.'],
            ['zafer', 'Don\'t promise him another stop without ringing me. There\'s a limit to this goodwill.'],
          ]);
        }
      }
      if (bus.health <= 0) {
        m.fail('The morning minibus was wrecked before its passengers were off.');
      }
      await m.goto(m.road('station_bes'), {
        vehicle: bus,
        r: 8,
        text: 'Use the Beşevler turnaround.',
      });
      await m.until(() => Math.abs(bus.speed) < 0.65);
      await m.talk([
        ['zafer', 'Is there a note under the visor? Don\'t read it aloud.'],
        ['kerem', 'It\'s a reminder about the clutch.'],
        ['zafer', 'Oh. Then somebody has taken the other note.'],
      ]);
      await m.goto(m.near('station_bes', 5, 3), {
        r: 6,
        vehicle: false,
        text: 'Leave the morning bus with Zafer at the turnaround.',
      });
      m.checkpoint('the_turnaround');
    }

    const second = m.car('minibus', m.road('market'), {
      color: '#e5ecee',
    });
    m.protect(second, 'The reserve minibus was lost with the fare tin aboard.');
    await m.talk([
      ['zafer', 'The spare is at the market. I\'ll limp the morning one home. Count the passengers before anybody counts you.'],
      ['kerem', 'Is the reserve insured?'],
      ['zafer', 'I haven\'t received a letter saying otherwise. I receive a lot of letters.'],
      ['defne', 'I need one more stop. The man is gone, but he left a folded sheet.'],
      ['kerem', 'On the seat?'],
      ['defne', 'On the floor. Let\'s not call him considerate.'],
    ]);

    await m.goto('market', {
      vehicle: false,
      text: 'Collect the spare minibus parked by the market.',
    });
    await m.enter(second);
    const last = m.timer(400, 'The last passengers missed their agreed stops and the relief shift was cancelled.');
    await m.goto(m.road('market'), {
      vehicle: second,
      r: 8,
      text: 'Make the Beşevler market stop.',
    });
    await m.until(() => Math.abs(second.speed) < 0.65);
    await m.talk([
      ['defne', 'Look at this. Five blocks and eight flat numbers. No prices next to any of them.'],
      ['kerem', 'I get those on delivery runs.'],
      ['defne', 'I get them on offers. Someone is asking our sellers to name their price before he does.'],
      ['kerem', 'Is that unusual?'],
      ['defne', 'Not if you know something they don\'t.'],
    ]);

    await m.goto(m.road('depot'), {
      vehicle: second,
      r: 8,
      text: 'Return the reserve bus to the depot.',
    });
    await m.until(() => Math.abs(second.speed) < 0.65);
    last.stop();
    await m.goto('depot', {
      vehicle: false,
      text: 'Step out at the fare desk.',
    });
    m.help('Press Interact to count the tin with Zafer.');
    await m.until(() => G.input.hit('interact'));
    await m.talk([
      ['zafer', 'One short. Your grandmother travelled for nothing.'],
      ['kerem', 'She wasn\'t in it.'],
      ['zafer', 'Then I\'ve made money on your grandmother. Don\'t tell her. She\'ll want half.'],
      ['defne', 'May I keep the sheet?'],
      ['kerem', 'You aren\'t going to ask me to drive round those addresses, are you?'],
      ['defne', 'No. You\'re going to say no to somebody today and I want it to count.'],
    ]);
  },
};
