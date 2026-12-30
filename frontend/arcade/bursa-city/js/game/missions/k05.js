import { G } from '../../core/g.js';

export default {
  id: 'k05',
  title: 'The Loose End',
  char: 'kerem',
  chapter: 1,
  after: ['d03'],
  start: 'fuel',
  giver: 'zafer',
  reward: 5250,
  date: '2024-10-01',
  hour: 17.5,
  weather: 'overcast',
  brief: 'Keep the archive courier in sight along İzmir Yolu and find out where the file is headed.',

  async run(m) {
    if (!m.from) {
      await m.talk([
        ['zafer', 'The courier stops along here every evening. I sent you the plate, not a pin. He never stays long.'],
        ['kerem', 'What if he gets ahead of me?'],
        ['zafer', 'He gets ahead of everybody. Then we all see him again at the lights.'],
        ['defne', 'I need the envelope intact. I don\'t need a chase.'],
        ['kerem', 'So what happens when he notices I\'ve taken a personal interest in his envelope?'],
        ['defne', 'Then you let him go and send me a voice note when you\'ve pulled over.'],
      ]);

      const loan = m.car('civik', m.road('garage'), {
        color: '#586064',
      });
      await m.goto('garage', {
        vehicle: false,
        text: 'Collect Zafer’s loan car.',
      });
      await m.enter(loan);
      // He faces the way the player arrives, so that nobody has to turn round in the side street.
      const frontage = m.road('fuel');
      const ahead = { x: frontage.x + 38, z: frontage.z };
      const pullOff = m.road({ x: frontage.x - 32, z: frontage.z }, ahead);
      // The courier's car stands there only once somebody can see it: left alone for long it gets shoved about.
      await m.goto(pullOff, {
        r: 190,
        vehicle: loan,
        text: 'Wait at the pull-off before picking up the courier.',
      });
      const runner = m.car('fluans', m.road('fuel', ahead), {
        locked: true,
        color: '#8e9287',
      });
      await m.goto(pullOff, {
        r: 6,
        vehicle: loan,
        text: 'Wait at the pull-off before picking up the courier.',
      });
      m.objective('Shadow the courier towards İzmir Yolu.');
      await m.tail(runner, ['station_bes'], {
        min: 24,
        max: 115,
      });
      if (loan.health <= 0) m.fail('The loan car was wrecked before confirming the plate.');
      await m.talk([
        ['kerem', 'That\'s the plate from the car park. He\'s got a second envelope in the back window.'],
        ['defne', 'My envelope is indeed ageing very well. Please stop talking like it\'s your passenger.'],
        ['baris', 'Let the car go, Kerem.'],
        ['kerem', 'Where are you?'],
        ['baris', 'On the side you didn\'t look at. I wish you\'d looked at it first.'],
      ]);

      await m.goto('underpass', {
        vehicle: false,
        text: 'Pull off at the underpass and send Defne the plate from the pavement.',
      });
      m.help('Press Interact to give Defne the confirmed plate.');
      await m.until(() => G.input.hit('interact'));
      await m.talk([
        ['defne', 'Get clear of traffic before you call again.'],
        ['kerem', 'If I get any clearer of traffic, I\'ll be in it coming the other way.'],
      ]);
      m.checkpoint('plate_confirmed');
    }

    const lane = m.road('roundabout', 'station_bes');
    const runner = m.car('fluans', lane, {
      locked: true,
      color: '#8e9287',
    });
    const start = m.road({
      x: lane.x - Math.sin(lane.heading) * 24,
      z: lane.z - Math.cos(lane.heading) * 24,
    }, 'station_bes');
    const pursuit = m.car('civik', start, {
      color: '#586064',
    });
    const loaned = m.protect(pursuit, 'The loan car could not complete the highway pursuit.');
    await m.talk([
      ['baris', 'I\'ve got an instruction that says you went home.'],
      ['kerem', 'Did you write it yourself?'],
      ['baris', 'I had a good pen and a bad morning.'],
      ['defne', 'He\'s headed down İzmir Yolu. Kerem, stay where you can see him, not where he can feel you.'],
      ['kerem', 'All right. From now on I shall be a reassuring presence in his mirrors.'],
    ]);

    await m.enter(pursuit);
    m.objective('Catch up to the courier on the D200 corridor without wrecking the file car.');
    const safe = m.protect(runner, 'The courier’s car was wrecked with the archive file still inside.');
    const clock = m.timer(260, 'The courier reached his handoff before Kerem got close enough to identify it.');
    await m.chase(runner, ['roundabout', 'station_bes', 'station_ata', 'underpass', 'north_gate'], {
      catch: true,
      dist: 11,
      giveUp: 240,
    });
    clock.stop();
    safe?.();
    loaned?.();
    runner.drive({ to: m.road('north_gate'), style: 'brisk' });

    await m.goto('north_gate', {
      vehicle: false,
      text: 'Meet the courier at the agreed pull-off, on foot.',
    });
    m.objective('Wait for the courier to pull in.');
    const patience = G.time + 40;
    const meeting = m.place('north_gate');
    await m.until(() => runner.health <= 0 || runner.gone || !(G.time < patience)
      || Math.hypot(runner.pos.x - meeting.x, runner.pos.z - meeting.z) < 30);
    m.help('Press Interact to read the transfer docket he offers you.');
    await m.until(() => G.input.hit('interact'));
    await m.talk([
      ['baris', 'He\'ll give you the docket, not the file. I told him you\'d take a reasonable offer.'],
      ['kerem', 'You told him I was reasonable?'],
      ['baris', 'I needed him to think you could be talked to.'],
      ['defne', 'The docket\'s better. Signed delivery. Site A, temporary housing. We know where to look now.'],
      ['kerem', 'Then why does everything on the form say nobody lives there?'],
      ['baris', 'Because everyone who signs that one goes home to quite a nice flat.'],
    ]);

    await m.goto('teahouse', {
      vehicle: false,
      text: 'Give Defne the docket away from the road.',
    });
    m.help('Press Interact to leave the docket in Defne’s folder.');
    await m.until(() => G.input.hit('interact'));
    await m.talk([
      ['defne', 'We start with the people who are supposedly not there.'],
      ['kerem', 'Can we go in the daylight?'],
      ['defne', 'If they work shifts, daylight isn\'t when they\'re there.'],
      ['kerem', 'Right. I\'ll ask Gran if she has another torch.'],
    ]);
  },
};
