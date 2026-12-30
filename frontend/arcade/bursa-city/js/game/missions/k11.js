import { G } from '../../core/g.js';

export default {
  id: 'k11',
  title: 'Three Stops, Six Keys',
  char: 'kerem',
  chapter: 3,
  after: ['d08'],
  start: 'depot',
  giver: 'nermin',
  reward: 4625,
  date: '2026-07-16',
  hour: 15,
  weather: 'clear',
  brief: 'Test a temporary housing route so nobody is promised a room they cannot reach or use.',

  async run(m) {
    if (!m.from) {
      await m.talk([
        ['nermin', 'Three possible rooms. If I say \'accessible\' I would like it to mean somebody got in.'],
        ['kerem', 'What if it\'s on a hill?'],
        ['nermin', 'Then somebody has to go up it before the word goes on my list.'],
        ['munevver', 'I can go up things. It\'s all the coming back down that costs me.'],
        ['defne', 'I\'ll get the keys. Take someone who actually needs the ride, not someone paid to say it works.'],
        ['zafer', 'That rules out the driver and leaves me the one waiting in the hot van.'],
      ]);

      const testBus = m.car('minibus', m.road('depot'), {
        color: '#e1e7ed',
      });
      const witness = m.ped('f_old', m.near('depot', -2, -1), {
        name: 'Münevver',
        clip: 'idle_fold',
      });
      await m.enter(testBus);
      await witness.enter(testBus, 1);
      m.objective('Measure the three door-to-door legs, including the complete stop at each door.');
      const test = m.timer(600, 'The housing office closed before the test route had all three timings.');
      const rooms = [
        ['park', 'Time the drop-off to the room beside the park.'],
        ['mosque', 'Time the courtyard drop-off, including the pause at the crossing.'],
        ['hill', 'Time the hill stop and check that the return trip is possible.'],
      ];
      for (const [place, text] of rooms) {
        await m.goto(m.road(place), {
          r: 9,
          vehicle: testBus, text,
        });
        m.help('Come to a complete stop at the door.');
        await m.until(() => Math.abs(testBus.speed) < 0.55);
        await m.wait(3);
      }
      if (testBus.health <= 0 || witness.health <= 0) {
        m.fail('The trial minibus and resident witness did not finish the route safely.');
      }
      test.stop();
      witness.leave();
      await m.goto('hill', {
        vehicle: false,
        text: 'Ask the witness for the return leg she would actually use.',
      });
      await m.talk([
        ['munevver', 'Nobody sees the uphill bit from a picture taken looking down.'],
        ['kerem', 'The best one is the first one. The park stop.'],
        ['nermin', 'Best at three in the afternoon. For the woman on nights that\'s a different building.'],
      ]);
      m.checkpoint('route_measured');
    }

    await m.goto('depot', {
      vehicle: false,
      text: 'Compare the timed route with the residents’ shift sheet.',
    });
    await m.talk([
      ['defne', 'Six keys, three rooms. You can\'t just count keys and say six people moved.'],
      ['kerem', 'People work nights. We could shift the start time around them.'],
      ['nermin', 'If the bus starts late, the people who need it early miss their appointment.'],
      ['munevver', 'Is there a chair while we\'re arguing about getting there?'],
      ['zafer', 'There will be if you agree I\'m allowed my seat back when we finish.'],
    ]);

    const early_shuttle = await m.choice('Which shuttle pattern goes on the trial sheet?', [
      'Start at dawn for appointments, then repeat later',
      'Start after the night shift; arrange early appointments separately',
    ]) === 0;
    m.flag('early_shuttle', early_shuttle);
    if (early_shuttle) {
      await m.talk([
        ['kerem', 'Dawn first. I\'m allowed to complain about it, but not to be late for it.'],
        ['nermin', 'I\'ll put that on the rota without the middle part.'],
      ]);
    } else {
      await m.talk([
        ['kerem', 'Night workers first. We\'ll need someone on call for the early ones.'],
        ['nermin', 'We will. See how nice that sounds until it\'s your telephone.'],
      ]);
    }

    await m.talk([
      ['zafer', 'What if the key desk shuts when the bus gets there?'],
      ['nermin', 'Then the key desk writes its times next to yours. I\'ll pin the whole sheet in the group.'],
      ['kerem', 'Last time you pinned something, Gran asked what was on the back.'],
      ['defne', 'She was right. The return trip was on the back. Take both pictures.'],
    ]);

    m.objective('Bring the agreed shuttle sheet and the reduced list of usable rooms to Nermin.');
    m.help('Press Interact to cross out the room that failed the route check.');
    await m.until(() => G.input.hit('interact'));
    await m.goto('kerem_home', {
      vehicle: false,
      text: 'Post the trial timetable at the block, with its exception on the front.',
    });
    m.help('Press Interact to post the trial plan.');
    await m.until(() => G.input.hit('interact'));
    await m.talk([
      ['defne', 'Don\'t say \'everyone can use it\'. Say which doors and which times we tested.'],
      ['kerem', 'All right. There are two rooms and a wait. We can work with that.'],
      ['munevver', 'For three years somebody has been telling me you can\'t. That\'s why I\'d like to see it.'],
      ['zafer', 'Anybody who wants the route to cost nothing is welcome to drive the minibus.'],
      ['kerem', 'Shall I put that on the sheet?'],
      ['zafer', 'It\'s already on the steering wheel.'],
    ]);
  },
};
