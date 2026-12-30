import { G } from '../../core/g.js';

export default {
  id: 'b05',
  title: 'Please Use the Front Door',
  char: 'defne',
  chapter: 3,
  after: ['d07'],
  start: 'site_c',
  giver: null,
  reward: 5125,
  date: '2026-05-22',
  hour: 19,
  weather: 'rain',
  brief: 'Hold the site office’s records through a lockout and get the shift workers out without a brawl.',

  async run(m) {
    if (!m.from) {
      await m.talk([
        ['defne', 'How many people are outside the office?'],
        ['baris', 'Enough to stop a door opening. Not enough to pay last Friday\'s wages.'],
        ['kerem', 'Who told them the papers were going to be destroyed?'],
        ['baris', 'I left a voice note for one man. By the time I got here half the shift had heard it.'],
        ['cengiz', 'I\'ve come round the service side. The front is mine only when nobody wants in.'],
        ['defne', 'Find someone who can speak for the shifts. Get them to tell us who is still inside.'],
      ]);

      m.ped('kerem', m.near('site_c', 7, 4), {
        clip: 'wave',
      });
      m.objective('Keep the file in the office while the trapped staff leave in order.');
      const siege = m.timer(165, 'The crowd forced the office shut before the last shift worker reached the open gate.');
      const workers = [
        { dx: -4, dz: 4, gx: 4, gz: 4, name: 'Figen', model: 'f_suit' },
        { dx: -7, dz: 2, gx: 5, gz: 0, name: 'Dursun', model: 'm_worker' },
        { dx: 1, dz: 5, gx: 10, gz: 0, name: 'Hikmet', model: 'm_shop' },
      ];
      for (const { dx, dz, gx, gz, name, model } of workers) {
        const desk = m.near('site_c', dx, dz);
        const exit = m.near('site_c', gx, gz);
        const worker = m.ped(model, desk, {
          name,
          clip: 'idle_fold',
        });
        await m.goto(desk, { r: 2, vehicle: false, text: `Reach ${name} without opening the front door.` });
        m.protect(worker, `${name} was left behind in the site office during the lockout.`);
        m.help('Press Interact to confirm the worker’s name for the gate list.');
        await m.until(() => G.input.hit('interact'));
        await worker.walkTo(exit.x, exit.z, { run: false });
      }
      siege.stop();
      await m.talk([
        ['kerem', 'Somebody wanted his lunch tin. I let him go back for it.'],
        ['defne', 'You did what?'],
        ['kerem', 'His landlord wants cash. You\'d have let him go back too. You\'d just have called it a process.'],
        ['cengiz', 'I\'ll cover the wages that are actually due.'],
        ['baris', 'Say that at the front. Don\'t send me out to say it for you again.'],
      ]);

      await m.goto(m.near('site_c', 7, 4), {
        vehicle: false,
        text: 'Count the shift workers clear at the gate.',
      });
      await m.talk([
        ['kerem', 'Door\'s open this side. Are they asking to see the file or asking who gets paid?'],
        ['defne', 'Both. If we answer the first one loudly enough we can still leave them wrong about the second.'],
        ['baris', 'The loudest man at the front worked a double shift. He\'s not getting younger out there.'],
      ]);

      m.checkpoint('the_workers_out');
    }

    await m.goto(m.near('site_c', 7, 4), {
      vehicle: false,
      text: 'Meet the shift representative at the gate.',
    });
    await m.talk([
      ['selma', 'I can wait with the people at the front. Can you show me that the work ledger stays intact?'],
      ['defne', 'Separate the wage page from the disputed job file. Not physically. On the handover sheet.'],
      ['cengiz', 'Say how much is due. If I don\'t agree I\'ll say that in time for everyone to hear it.'],
      ['baris', 'That\'s a change. Leave me out of the second sentence if you can.'],
      ['kerem', 'I\'ve got room for the file box and two people. If we want a third we\'ll have to like them.'],
    ]);

    await m.talk([
      ['selma', 'I don\'t need the front door opened. I need the people out there to hear exactly what you sign.'],
    ]);

    m.objective('Complete a witnessed handover while the office is still open.');
    const papers = m.timer(180, 'The shift representative left before Defne and Cengiz could sign the same handover.');
    const desks = [
      [4, 4, 'Read the wage total where the representative can hear it.'],
      [-1, 2, 'Match the disputed job file to the original seal.'],
      [7, 4, 'Give the gate desk both signatures.'],
    ];
    for (const [dx, dz, text] of desks) {
      await m.goto(m.near('site_c', dx, dz), {
        r: 2,
        vehicle: false, text,
      });
      m.help('Press Interact to complete this part of the witnessed handover.');
      await m.until(() => G.input.hit('interact'));
    }
    papers.stop();
    await m.goto(m.near('site_c', 10, 0), {
      r: 2,
      vehicle: false,
      text: 'Witness the shift representative receiving the wage record.',
    });
    m.help('Press Interact to finish the gate handover.');
    await m.until(() => G.input.hit('interact'));

    const van = m.car('dobla', m.road('site_c', 'defne_office'), {
      color: '#cfcbc2',
    });
    await m.carry(1, 'site_c', m.near('site_c', 7, 4), 'Carry the sealed file box out to the van.');
    await m.enter(van);
    await m.goto('defne_office', {
      vehicle: false,
      text: 'Take the sealed file box to the separate intake desk.',
    });
    await m.talk([
      ['baris', 'They\'re letting the foreman out of the front now. Nobody carried him.'],
      ['cengiz', 'He thought they might.'],
      ['baris', 'I know. He spends half his time arranging for people to be frightened of him.'],
      ['defne', 'Leave the office unlocked after this. Put nothing inside it worth a siege.'],
      ['kerem', 'Do we still have to call it a site office?'],
      ['cengiz', 'It can be a room, if it pays its wages.'],
    ]);
  },
};
