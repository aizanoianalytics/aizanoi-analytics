import { G } from '../../core/g.js';

export default {
  id: 'd07',
  title: 'Stop Work, Start Again',
  char: 'defne',
  chapter: 3,
  after: ['k10'],
  start: 'site_b',
  giver: 'cengiz',
  reward: 3750,
  date: '2026-03-25',
  hour: 7.5,
  weather: 'drizzle',
  brief: 'Stop a compromised inspection before its disputed readings enter the official file.',

  async run(m) {
    if (!m.from) {
      await m.talk([
        ['cengiz', 'Somebody interfered with the morning test. There\'s a box with a seal that\'s already broken.'],
        ['defne', 'There were two labels on a box last time. You said it was an old box.'],
        ['cengiz', 'Today I am saying it isn\'t good enough.'],
        ['defne', 'Today the report would have kept your best block on the list instead of your worst.'],
        ['cengiz', 'Today we have an actual loose support. If you want to argue, do it over here.'],
        ['nermin', 'The gate camera shows the first shift. They have never been early for me in their lives.'],
      ]);

      m.objective('Stop the compromised inspection before the crew enters the work area.');
      const car = m.car('cloo', m.road('site_b', 'factory_gate'), {
        color: '#788a9a',
      });
      const shift = m.timer(660, 'The inspection began before Defne reached all three stop-work points.');
      const checks = [
        ['site_b', 'Show the crew the disputed test number.'],
        ['factory_gate', 'Hold the next batch at the gate desk.'],
        ['site_c', 'Tell the receiving supervisor the result must not be entered.'],
      ];
      for (const [i, [place, text]] of checks.entries()) {
        if (i === 1) await m.enter(car);
        await m.goto(place, {
          r: 4,
          vehicle: false, text,
        });
        m.help('Press Interact to record the stop-work notice.');
        await m.until(() => G.input.hit('interact'));
      }
      shift.stop();
      await m.talk([
        ['defne', 'No entry, no sample moves, nobody gets to turn this result into a demolition date.'],
        ['cengiz', 'Is it still called sabotage if it stops the bad work?'],
        ['defne', 'It was sabotage before we got here. What we do now gets a piece of paper and a time on it.'],
        ['nermin', 'And a signature. Put a space where it won\'t be squeezed in under \'comments\'.'],
      ]);

      await m.goto('cengiz_office', {
        vehicle: false,
        text: 'Bring the stop-work notices to the test review.',
      });
      await m.talk([
        ['nermin', 'The workmen want to know if standing here is on the clock.'],
        ['cengiz', 'It is. They weren\'t the ones who wrote the wrong work order.'],
        ['defne', 'Put that in the notice as well. People can be quite forgiving after they\'ve paid you.'],
        ['cengiz', 'I remember. I was a man waiting beside a mixer once.'],
      ]);

      m.checkpoint('work_stopped');
    }

    await m.goto('cengiz_office', {
      vehicle: false,
      text: 'Attend the test review after the shift is stood down.',
    });
    await m.talk([
      ['cengiz', 'A private surveyor can tell us whether it needs shoring tomorrow. I can pay his call-out.'],
      ['defne', 'Get emergency shoring advice either way. I\'m asking who checks the sample chain.'],
      ['selma', 'A repeat under the same people isn\'t independent just because it happens twice.'],
      ['nermin', 'How long for an independent test?'],
      ['defne', 'Long enough to tell people we actually have to move them out of parts of the block.'],
      ['cengiz', 'And long enough to get a bill for that before you know what the rest costs.'],
    ]);

    const independent_test = await m.choice('What follows the emergency safety work?', [
      'Commission an independent test and publish its terms',
      'Take the faster private survey and keep the evidence challenge separate',
    ]) === 0;
    m.flag('independent_test', independent_test);
    if (independent_test) {
      await m.talk([
        ['defne', 'Put the laboratory, witness rota and notice period in the commission.'],
        ['nermin', 'I\'ll find the witnesses. They can complain in shifts.'],
        ['cengiz', 'Charge me for the call-out. Don\'t give me the report to approve.'],
      ]);
    } else {
      await m.talk([
        ['defne', 'Get the quick safety survey. It cannot replace a review of the original evidence.'],
        ['selma', 'Separate files. I can work with that. Don\'t staple them together to save a folder.'],
        ['cengiz', 'The bill will still come addressed to the person who was cheapest to ask.'],
      ]);
    }

    await m.goto(m.near('cengiz_office', 3, 2), {
      r: 2,
      vehicle: false,
      text: 'Separate the emergency advice sheet from the disputed inspection file.',
    });
    m.help('Press Interact to record the separate references.');
    await m.until(() => G.input.hit('interact'));

    m.objective('Transfer the disputed inspection material to a neutral desk.');
    await m.talk([
      ['selma', 'Don\'t fill the empty time on the old record in. Put today\'s time on a new line.'],
      ['defne', 'If they want to say why the old one was blank, they\'ll have room.'],
      ['nermin', 'There\'s a phrase we can use at the next meeting. Have you got room to explain?'],
    ]);

    const transfer = m.car('cloo', m.road('cengiz_office', 'defne_office'), {
      color: '#788a9a',
    });
    await m.carry(1, 'cengiz_office', m.near('cengiz_office', 3, 2), 'Carry the disputed job file out to the car.');
    await m.enter(transfer);
    await m.goto('defne_office', {
      vehicle: false,
      text: 'Transfer the disputed job file to the intake desk.',
    });
    m.help('Press Interact to record who held the file and when.');
    await m.until(() => G.input.hit('interact'));
    await m.talk([
      ['defne', 'This is the first report I\'ve filed that actually says work should stop.'],
      ['nermin', 'Never let someone call that a blank page.'],
      ['cengiz', 'It isn\'t. I can hear the day\'s wages going on it.'],
      ['defne', 'Then let\'s make sure the people earning them are still here to collect them.'],
    ]);
  },
};
