import { G } from '../../core/g.js';

export default {
  id: 'd06',
  title: 'A Mistake in Duplicate',
  char: 'defne',
  chapter: 3,
  after: ['k09'],
  start: 'phoneshop',
  giver: null,
  reward: 0,
  date: '2025-12-02',
  hour: 21,
  weather: 'fog',
  brief: 'Shake off a police stop attached to the wrong file, then take the right file to Selma.',

  async run(m) {
    if (!m.from) {
      await m.talk([
        ['volkan', 'The visiting officer wants the original. The man on the phone wants the same original.'],
        ['defne', 'Who did he say he was?'],
        ['volkan', 'He didn\'t, but he said \'as agreed\', which is how I know we haven\'t agreed.'],
        ['selma', 'My desk did not request a collection. Nobody outside that room needs your papers tonight.'],
        ['defne', 'Volkan sent me a photo of the notice. That\'s my plate at the top.'],
        ['selma', 'For the car we took into custody last month. Your current car has its old number on someone\'s form.'],
        ['volkan', 'Shall I print a sign saying Which Defne?'],
        ['defne', 'If you could do that without putting my name on it.'],
      ]);

      const loan = m.car('cloo', m.road('phoneshop', 'carpark_roof'), {
        color: '#788a9a',
      });
      await m.goto(m.near('phoneshop', 3, -2), {
        vehicle: false,
        text: 'Collect the sealed copy from Volkan.',
      });
      m.help('Press Interact to take the sealed file.');
      await m.until(() => G.input.hit('interact'));
      await m.enter(loan);
      m.objective('Lose the mistaken police pursuit before the evidence appointment closes.');
      const clock = m.timer(190, 'The evidence appointment closed while the patrols were still following Defne.');
      await m.escape(2);
      if (loan.health <= 0) {
        m.fail('The borrowed car was wrecked with the certified copy inside.');
      }
      clock.stop();
      await m.talk([
        ['selma', 'Are you stopped?'],
        ['defne', 'Yes. In fact, I\'ve never thought so highly of being stationary.'],
        ['selma', 'Keep the seal in sight. I\'ll arrange a desk with an officer whose paperwork I can see.'],
        ['volkan', 'The notice has two registration numbers on it now. It\'s learning arithmetic.'],
      ]);

      await m.goto('carpark_roof', {
        vehicle: false,
        text: 'Check in at Selma’s temporary contact point on foot.',
      });
      m.help('Press Interact to read her safe handover instructions.');
      await m.until(() => G.input.hit('interact'));
      await m.talk([
        ['defne', 'He\'s put \'witness vehicle\' on the envelope. I got \'suspect vehicle\' when I was driving it.'],
        ['selma', 'If these were made by the same office, somebody can explain that in writing.'],
        ['volkan', 'Can they do that without using a fresh envelope? I think we\'ve had enough of them this week.'],
        ['defne', 'It can be the last one. Fold it and keep it dry.'],
      ]);

      m.checkpoint('no_lights_behind');
    }

    await m.goto('carpark_roof', {
      vehicle: false,
      text: 'Meet Kerem and verify the file seal before moving again.',
    });
    await m.talk([
      ['kerem', 'Were they looking for the driver or the papers?'],
      ['defne', 'No one asked me if I was Defne. They only asked me to leave both hands where they were.'],
      ['kerem', 'Hard to do when you\'re holding both papers and the steering wheel.'],
      ['selma', 'The copied notice is now part of the case. You are not going to pay for somebody\'s poor filing.'],
      ['defne', 'I would settle for never having to hear its siren again.'],
    ]);

    m.objective('Deliver the certified copy and identify the contradictory entries.');
    await m.goto('police', {
      vehicle: false,
      text: 'Check in at Selma’s desk on foot, not the vehicle entrance.',
    });
    m.help('Press Interact to set the sealed file on the intake desk.');
    await m.until(() => G.input.hit('interact'));
    const report = await m.choice('Which discrepancy belongs in the intake summary?', [
      'Two weights share the same signed invoice number',
      'The copies are printed on different paper',
    ]);
    if (report !== 0) {
      await m.talk([
        ['selma', 'That\'s a useful observation, not the discrepancy. Try the weight and the invoice number.'],
      ]);
    } else {
      await m.talk([
        ['selma', 'Good. I\'ll take a statement about the weights, not an opinion about the man with the lorry.'],
      ]);
    }

    m.objective('Check the corrected entry before countersigning it.');
    await m.say('selma', 'The date is the date we received it, not when the officer decided she wanted it.');

    await m.goto(m.near('police', 4, 3), {
      vehicle: false,
      text: 'Record and countersign the corrected intake summary.',
    });
    m.help('Press Interact to countersign the summary.');
    await m.until(() => G.input.hit('interact'));
    await m.talk([
      ['defne', 'One original for two loads, and the report sample has two labels. The fold is the same.'],
      ['selma', 'One kind of paperwork might have told them the other kind would be easy.'],
      ['kerem', 'Does that mean you can arrest the form now?'],
      ['selma', 'Likely not. But it may spend its last years in a box, which is the closest I can promise.'],
      ['volkan', 'We have a form like that under the repair bench. Keeps the short leg honest.'],
    ]);
  },
};
