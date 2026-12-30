import { G } from '../../core/g.js';

export default {
  id: 'k03',
  title: 'Scooters Don’t Have Reverse',
  char: 'kerem',
  chapter: 1,
  after: ['d02'],
  start: 'garage',
  giver: 'zafer',
  reward: 4250,
  date: '2024-07-15',
  hour: 16,
  weather: 'clear',
  brief: 'Race around the estate for a chance to talk to the yard runner.',

  async run(m) {
    if (!m.from) {
      await m.talk([
        ['zafer', 'If that scooter sounds like a drawer full of forks, it\'s doing fine.'],
        ['kerem', 'Is there a quieter setting?'],
        ['zafer', 'Yes. Standing next to it.'],
        ['baris', 'You still turn your left foot out before a corner? You did it on my bicycle.'],
        ['kerem', 'I did it after you removed the brake.'],
        ['baris', 'You never did say thank you for making you fast.'],
        ['zafer', 'The runner at the yards is racing. Fastest ones get his tea break.'],
      ]);

      await m.goto('garage', {
        vehicle: false,
        text: 'Find your scooter by the start.',
      });
      const scooter = m.car('scooter', m.road('garage'), {
        color: '#d3a333',
      });
      m.objective('Ride the qualifying loop.');
      await m.enter(scooter);
      const warmup = m.timer(420, 'The heat closed before Kerem finished the qualifying circuit.');
      const shortLoop = ['industry', 'factory_gate', 'warehouse', 'garage'];
      const qualifying = await m.race(shortLoop, {
        rivals: [
          { car: 'scooter', name: 'Yard runner' },
          { car: 'scooter', name: 'Gasket' },
        ],
        laps: 1,
      });
      if (scooter.health <= 0) {
        m.fail('The borrowed scooter was wrecked in the qualifying heat.');
      }
      warmup.stop();
      if (qualifying > 2) {
        m.fail('Kerem missed the two qualifying positions for the runner’s final.');
      }

      await m.talk([
        ['baris', 'First time I saw you on two wheels you went through a curtain.'],
        ['kerem', 'Your mother kept it up as a warning.'],
        ['baris', 'She kept it up because it matched the couch. We didn\'t have another curtain.'],
        ['zafer', 'Go again. The petrol in the orange one is mine. The petrol in the other one is a loan.'],
      ]);

      await m.goto('garage', {
        vehicle: false,
        text: 'Step off and check the final route on the board.',
      });
      m.help('Press Interact to check in for the final.');
      await m.until(() => G.input.hit('interact'));
      await m.talk([
        ['kerem', 'When did we start having a board?'],
        ['zafer', 'When somebody wrote \'winner\' on my bus in chalk.'],
      ]);
      m.checkpoint('the_final');
    }

    const finalBike = m.car('scooter', m.road('industry'), {
      color: '#bb702f',
    });
    // The one-way roads lead a long way round to it.
    m.protect(finalBike, 'The scooter did not survive the final heat.', 900);
    await m.talk([
      ['zafer', 'Different scooter. This one has two mirrors and an entirely imaginary service history.'],
      ['kerem', 'What\'s the serious part of this?'],
      ['zafer', 'They pay him to keep quiet. He can still congratulate you. No one films that.'],
      ['baris', 'Or you could ask me who pays a runner.'],
      ['kerem', 'Would you tell me?'],
      ['baris', 'I\'d ask how your gran is. How is your gran?'],
    ]);

    await m.goto('industry', {
      vehicle: false,
      text: 'Meet the riders at the final’s starting point.',
    });
    m.objective('Finish above at least one rider in the industrial final.');
    await m.enter(finalBike);
    const final = m.timer(600, 'The yards closed the circuit before Kerem reached the finish.');
    const position = await m.race([
      'industry',
      'fuel_sanayi',
      'factory_gate',
      'scrapyard',
      'warehouse',
      'garage',
    ], {
      rivals: [
        { car: 'scooter', name: 'Yard runner' },
        { car: 'scooter', name: 'Gasket' },
      ],
      laps: 1,
    });
    final.stop();
    if (position > 2) {
      m.fail('The yard runner only agreed to speak to the first two riders.');
    }

    await m.goto('garage', {
      vehicle: false,
      text: 'Step off and meet the runner by the board.',
    });
    m.help('Press Interact to accept the runner’s note.');
    await m.until(() => G.input.hit('interact'));
    await m.talk([
      ['zafer', 'Says the man with the plans drinks tea at Rıfat\'s. Never takes sugar.'],
      ['kerem', 'I could have found that out by going for tea.'],
      ['zafer', 'You did. It was round the corner and through six industrial estates.'],
      ['baris', 'Your left foot still sticks out.'],
      ['kerem', 'You still notice.'],
      ['baris', 'There aren\'t that many things that happen the way they used to.'],
    ]);
  },
};
