import { G } from '../../core/g.js';

export default {
  id: 'd02',
  title: 'Which Side of the Label',
  char: 'defne',
  chapter: 1,
  after: ['d01'],
  start: 'site_a',
  giver: 'cengiz',
  reward: 5000,
  date: '2024-06-28',
  hour: 10,
  weather: 'clear',
  brief: 'Photograph a concrete core from extraction to label, not just the frame the office wants.',

  async run(m) {
    if (!m.from) {
      await m.talk([
        ['cengiz', 'Don\'t wear the good shoes on this side of the gate.'],
        ['defne', 'I haven\'t worn the good shoes in six weeks.'],
        ['cengiz', 'You see? I am training you.'],
        ['defne', 'The building group asked for Block A after the earthquakes. Why does the order say Block C?'],
        ['cengiz', 'Because C gave access and A gave Nermin.'],
        ['nermin', 'A gave you Tuesday between ten and eleven. You asked for the keys on Monday.'],
        ['cengiz', 'Some cracks don\'t keep office hours.'],
        ['nermin', 'Some contractors don\'t keep appointments.'],
      ]);

      const technician = m.ped('m_worker', 'site_a', {
        name: 'Test technician',
        clip: 'fix',
      });
      m.objective('Photograph the core test at Site A.');
      const first = m.timer(115, 'The technician packed the kit before the extraction point and crate were recorded.');
      const shots = [
        [5, 3, 'Photograph the extraction mark.'],
        [-4, 4, 'Photograph the crate with the number visible.'],
      ];
      for (const [dx, dz, text] of shots) {
        await m.goto(m.near('site_a', dx, dz), {
          r: 2,
          text,
        });
        const tip = `Press ${m.key('camera')} to photograph the marked point.`;
        m.objective(tip);
        m.help(tip);
        await m.until(() => G.input.hit('camera'));
        technician.play('pick_up', { loop: false });
        await m.wait(1.5);
      }
      first.stop();
      await m.talk([
        ['defne', 'Wait. Can I have one frame with the number and the core together?'],
        ['cengiz', 'You can have the number as large as you like.'],
        ['defne', 'Together was the expensive word in that sentence.'],
        ['nermin', 'If this is a demonstration, could you demonstrate on the right building?'],
        ['cengiz', 'A real test costs me twice when I do it in front of you.'],
      ]);

      await m.talk([
        ['defne', 'I can read both labels from here. One underneath the other.'],
        ['nermin', 'The underneath one will be the label you\'ll want later.'],
        ['cengiz', 'Or the underside of an old crate. We\'re not a museum.'],
      ]);
      m.checkpoint('the_test_table');
    }

    await m.goto('site_b', {
      vehicle: false,
      text: 'Find the receiving table at the second site.',
    });
    const assistant = m.ped('m_worker', 'site_b', {
      name: 'Lab assistant',
      clip: 'idle_fold',
    });
    await m.talk([
      ['defne', 'I want the receiving slip before that crate is lifted.'],
      ['cengiz', 'Don\'t put a man\'s face in your file because a label won\'t sit straight.'],
      ['defne', 'Then leave the date in the scan. The office can have a nice afternoon without changing mine.'],
      ['cengiz', 'I can get you a desk where people ask for your opinion. I\'m not sure you want this one.'],
      ['defne', 'The opinion on the table is currently mine.'],
    ]);

    m.objective('Photograph the receiving slip, label and compression-test number.');
    const table = m.timer(100, 'The lab assistant cleared the table before its sequence could be recorded.');
    const angles = [[4, 1], [0, 4], [-4, 1]];
    for (const [dx, dz] of angles) {
      await m.goto(m.near('site_b', dx, dz), {
        r: 2,
        text: 'Move to the next marked observation point.',
      });
      const tip2 = `Press ${m.key('camera')} to make the next record.`;
      m.objective(tip2);
      m.help(tip2);
      await m.until(() => G.input.hit('camera'));
    }
    table.stop();
    assistant.play('pick_up', { loop: false });

    const sample_record = await m.choice('Which record goes in Defne’s file?', [
      'Retain the unretouched original',
      'File the office set and annotate the discrepancy',
    ]) === 0;
    m.flag('sample_record', sample_record);
    if (sample_record) {
      await m.talk([
        ['defne', 'The original stays as it is. The office can attach its objections.'],
        ['cengiz', 'Tell them I didn\'t tell you to delete it.'],
        ['defne', 'You didn\'t. You asked which desk I wanted.'],
      ]);
    } else {
      await m.talk([
        ['defne', 'I\'ll file their set. In the index it says the two labels didn\'t match.'],
        ['cengiz', 'You write like a woman expecting to be cross-examined.'],
        ['defne', 'I was expecting a lab report, but I\'m flexible.'],
      ]);
    }

    await m.goto('cengiz_office', {
      vehicle: false,
      text: 'Return the numbered slip without signing the release.',
    });
    m.help('Press Interact to log the test sequence.');
    await m.until(() => G.input.hit('interact'));
    await m.talk([
      ['nermin', 'What have we learnt about our concrete?'],
      ['defne', 'Nothing yet. We\'ve learnt quite a bit about the container.'],
      ['nermin', 'The container won\'t come down on my head.'],
      ['cengiz', 'That\'s the first thing all three of us agree on.'],
    ]);
  },
};
