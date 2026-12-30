import { G } from '../../core/g.js';

export default {
  id: 'd09',
  title: 'A Sound Room',
  char: 'defne',
  chapter: 3,
  after: ['k11'],
  start: 'park',
  giver: 'oguz',
  reward: 3750,
  date: '2026-08-20',
  hour: 18,
  weather: 'fair',
  brief: 'Get a rehearsal hearing through a deliberately bad venue and give tenants a usable way to be heard.',

  async run(m) {
    if (!m.from) {
      await m.talk([
        ['oguz', 'If we hold a hearing in an empty room, it\'ll sound full if you stand next to the wall.'],
        ['defne', 'I want the opposite. A full room where the last person can hear what the first one said.'],
        ['nermin', 'We used the teahouse before. Last time the back row voted on a different question.'],
        ['rifat', 'They were very decisive about it. I was sorry to turn the kettle back on.'],
        ['defne', 'We can try the park edge first. If the road wins, we\'ll move it.'],
        ['oguz', 'I\'ve done entire poems that ought to have been lost to the road. This isn\'t one of them.'],
      ]);

      m.objective('Find the three listening positions and record the rehearsal from each one.');
      const rehearsal = [
        { dx: -6, dz: 3, clip: 'talk', text: 'Check the front-row reading mark.' },
        { dx: 3, dz: 8, clip: 'wave', text: 'Check the side listening mark by the path.' },
        { dx: 6, dz: -6, clip: 'lean_rail', text: 'Check what reaches the back row.' },
      ];
      const speaker = m.ped('m_fan', m.near('park', 2, 0), {
        name: 'Reader',
        clip: 'talk',
      });
      const sound = m.timer(155, 'The park rehearsal ended before the back-row sound check was recorded.');
      for (const { dx, dz, clip, text } of rehearsal) {
        await m.goto(m.near('park', dx, dz), {
          r: 1.5,
          vehicle: false, text,
        });
        speaker.play(clip, { loop: true });
        m.help('Press Interact to confirm what the listener at this mark actually heard.');
        await m.until(() => G.input.hit('interact'));
        await m.wait(1);
      }
      sound.stop();
      await m.talk([
        ['oguz', 'Back row could hear the lorry and the word \'cost\'. An honest summary, but not enough.'],
        ['defne', 'We\'ll put the commitments in writing and read them twice indoors.'],
        ['nermin', 'The loud people will say we are wasting their time.'],
        ['rifat', 'We are. They\'ve had everybody else\'s for free.'],
      ]);

      await m.carry(2, 'park', m.near('park', 6, 6), 'Carry the hearing boards to the park exit.');
      await m.talk([
        ['oguz', 'I could ask the lads to give us quiet for ten minutes. They could do it in pairs.'],
        ['defne', 'Ask two of them to put a plain summary in the building group. Give the loudness a job.'],
        ['rifat', 'Bring your own pencils. Nothing I lend out comes back shorter unless somebody enjoyed it.'],
      ]);

      m.checkpoint('sound_check_complete');
    }

    await m.goto('teahouse', {
      vehicle: false,
      text: 'Set up the rehearsal in the indoor room.',
    });
    await m.talk([
      ['defne', 'Tenants don\'t vote on the deeds. They still need to tell us what the plan would do to them.'],
      ['nermin', 'Hold the comment until the reader finishes and use the same wording both times.'],
      ['oguz', 'You want me to stop people interrupting?'],
      ['defne', 'No. I want you to stop doing it yourself for long enough that they can copy you.'],
      ['oguz', 'That sounds like the start of a very quiet revolution.'],
      ['rifat', 'It sounds like people paying for the tea a bit later than usual.'],
    ]);

    m.objective('Read back the exact disputed wording to the rehearsal panel.');
    const wording = await m.choice('What has already been established?', [
      'Certain reports were forged; some buildings still need safety work',
      'All buildings are unsafe because their reports were forged',
    ]);
    if (wording === 0) {
      await m.talk([
        ['defne', 'Correct. Don\'t let anybody tell you one fact is an excuse to stop saying the other.'],
        ['oguz', 'That\'s one of the few lines I should actually read a second time.'],
      ]);
    } else {
      await m.talk([
        ['nermin', 'No. You said \'all\'. I\'ve got it on the sheet here. Say both things without joining them up.'],
        ['defne', 'Certain reports were forged. Some buildings still need safety work. First and second, not because.'],
      ]);
    }

    await m.goto(m.near('teahouse', 3, -11), {
      r: 2,
      vehicle: false,
      text: 'Put the corrected wording where the back row can read it.',
    });
    m.help('Press Interact to mount the public statement without private names.');
    await m.until(() => G.input.hit('interact'));
    await m.goto(m.near('teahouse', -3, -12), {
      r: 2,
      vehicle: false,
      text: 'Check that a late arrival can read the notice from the door.',
    });
    m.help('Press Interact to confirm where the second notice goes.');
    await m.until(() => G.input.hit('interact'));

    await m.goto('kerem_home', {
      vehicle: false,
      text: 'Deliver the rehearsal notes and tenant questions to the block.',
    });
    m.help('Press Interact to log the time and the points tenants can raise.');
    await m.until(() => G.input.hit('interact'));
    await m.talk([
      ['munevver', 'Are we expected to be grateful for a chair and a chance to sit in it?'],
      ['defne', 'Not at all. You\'re expected to tell us whose chair was missing.'],
      ['munevver', 'Well. Put that at the bottom in the bit nobody reads.'],
      ['nermin', 'I\'m putting it at the top. Under the title they were going to skip anyway.'],
    ]);
  },
};
