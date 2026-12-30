import { G } from '../../core/g.js';

export default {
  id: 'd05',
  title: 'Two Sides of the Footbridge',
  char: 'defne',
  chapter: 2,
  after: ['k08'],
  start: 'weapons',
  giver: 'volkan',
  reward: 3875,
  date: '2025-07-13',
  hour: 20,
  weather: 'fair',
  brief: 'Watch a handoff from the footbridge and decide how its witness can safely be recorded.',

  async run(m) {
    if (!m.from) {
      await m.talk([
        ['volkan', 'Two lads are filming the same scooter outside the shop and we still have to whisper.'],
        ['defne', 'We only have to whisper next to me. Leave before you start sounding like a lookout.'],
        ['volkan', 'What does a lookout sound like?'],
        ['defne', 'Like a man who has just asked what a lookout sounds like.'],
        ['volkan', 'All right. I brought somebody who knew your courier before he could afford a saloon.'],
        ['defne', 'Is he here to tell me or to find out what I know?'],
        ['volkan', 'Those aren\'t always separate in a small room.'],
      ]);

      // The named POI is on the west verge, not on the raised walk. Use the east flight.
      const rail = { x: -619, z: 328.7 };
      const watcher = m.ped('m_shop', rail, {
        name: 'Suat',
        clip: 'lean_rail',
      });
      await m.goto({ x: -587.8, z: 330 }, {
        r: 1.4, vehicle: false, text: 'Approach the east stairs of the Ata Bulvarı footbridge.',
      });
      const stop = m.road({ x: -619, z: 316 });
      const approach = m.road({ x: -616, z: 260 }, stop);
      const courier = m.car('fluans', approach, {
        color: '#8e9287',
        locked: true,
      });

      courier.drive({ to: stop, speed: 11, style: 'calm' });
      const stakeout = m.timer(130, 'The courier’s car passed the footbridge without a usable sighting.');
      await m.goto({ x: -597.5, z: 329.6 }, {
        r: 1.2, vehicle: false, text: 'Climb the east stairs to the top landing.',
      });
      const mark = { x: -607, z: 329.2 };
      await m.goto(mark, {
        r: 1.6, vehicle: false, text: 'Take the first observation mark on the bridge deck.',
      });
      m.objective('Watch the north approach for the grey saloon. Stay up on the bridge.');
      await m.until(() => Math.hypot(courier.pos.x - stop.x, courier.pos.z - stop.z) < 15);
      const tip = `Press ${m.key('camera')} to record the car at the footbridge.`;
      m.objective(tip);
      m.help(tip);
      const deck = G.world?.height(mark.x, mark.z) ?? 0;
      await m.until(() => G.input.hit('camera') && Math.abs((G.player.pos.y ?? 0) - deck) < 1.5);
      await m.goto(rail, {
        vehicle: false,
        text: 'Move to the witness at the far rail.',
      });
      watcher.play('phone', { loop: false });
      m.objective(`Press ${m.key('interact')} to log the time without recording Suat’s face.`);
      await m.until(() => G.input.hit('interact'));
      stakeout.stop();
      await m.talk([
        ['defne', 'What did he call the man in the passenger seat?'],
        ['volkan', 'Suat heard the driver use a name. He won\'t repeat it where the driver can see him.'],
        ['defne', 'Fair enough. I wouldn\'t ask him to repeat it where I can see the driver either.'],
      ]);
      await m.talk([
        ['defne', 'I can see the same car at both points. I can\'t see what\'s in the envelope.'],
        ['volkan', 'A good sentence. Nobody in there arrested before the end of it.'],
        ['defne', 'If you tell Suat he has to have seen more, he will go home and remember less.'],
        ['volkan', 'All right. I\'ll just tell him where the tea is.'],
      ]);

      m.checkpoint('sighting_logged');
    }

    await m.goto('park', {
      vehicle: false,
      text: 'Meet the witness away from the traffic and the bridge.',
    });
    await m.talk([
      ['volkan', 'He used to put the money down in the same café every Thursday. Suat did the till.'],
      ['defne', 'Did Suat see a company name or a person?'],
      ['volkan', 'A name on the receipt. Not the same one you have on the permit.'],
      ['selma', 'I can protect his address if he signs. I can\'t promise he\'ll never be questioned.'],
      ['defne', 'If we keep it anonymous I can check the receipts, but I can\'t use him to prove who paid.'],
      ['volkan', 'Tell him that first. Not after the thank you.'],
    ]);

    m.help('Press Interact to read the consent form with the witness.');
    await m.until(() => G.input.hit('interact'));
    const named_witness = await m.choice('How does Suat want his account recorded?', [
      'Take the signed statement he offers',
      'Accept an anonymous lead and verify it independently',
    ]) === 0;
    m.flag('named_witness', named_witness);
    if (named_witness) {
      await m.talk([
        ['selma', 'Tell Suat he can take a break whenever he needs one. These aren\'t train doors.'],
        ['defne', 'He wants his receipt book back when we\'re done.'],
        ['volkan', 'His wife thinks all the receipts from Thursdays are for spinach.'],
      ]);
    } else {
      await m.talk([
        ['defne', 'No name in the file. We start with transaction dates alone.'],
        ['selma', 'It still helps. It just doesn\'t do everything you\'d like it to do.'],
        ['volkan', 'Let me tell him that. It\'s the first comfort he\'s had all evening.'],
      ]);
    }

    m.objective('Deliver the sighting log to Selma and keep the witness out of the public copy.');
    await m.goto('police', {
      vehicle: false,
      text: 'Take the public and private copies to the front desk.',
    });
    m.help('Press Interact to seal the witness material separately.');
    await m.until(() => G.input.hit('interact'));
    await m.talk([
      ['selma', 'Do you know how long a number can sit in a file before it means anything?'],
      ['defne', 'Until the next number.'],
      ['selma', 'Sometimes. Sometimes until someone gets tired of being the only one who knows it.'],
      ['volkan', 'Whoever he is, he\'s driving in a wedding convoy. Saturday, twenty-third of August.'],
      ['defne', 'Then he\'d better be on time. I want to see who he is when he\'s doing somebody a favour.'],
    ]);
  },
};
