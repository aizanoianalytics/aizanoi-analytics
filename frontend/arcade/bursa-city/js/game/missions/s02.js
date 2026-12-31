import { G } from '../../core/g.js';

export default {
  id: 's02',
  side: true,
  title: 'Boundary Stone',
  char: 'defne',
  after: ['d03'],
  start: 'yaylacik_square',
  giver: null,
  reward: 4500,
  brief: 'Measure a disputed Yaylacık field edge, tail a surveyor’s car and settle the line honestly.',

  async run(m) {
    if (!m.from) {
      const ismail = m.ped('m_old', m.near('yaylacik_square', -2, 2), {
        name: 'İsmail Amca',
        clip: 'talk',
      });
      const hacer = m.ped('f_scarf', m.near('yaylacik_square', 2, 2), {
        name: 'Hacer Teyze',
        clip: 'idle_fold',
      });
      await m.talk([
        [ismail, 'Two metres of pear ridge do not grow legs in November, Hacer Hanım.'],
        [hacer, 'Nor does my lucerne row bend by itself every time your tractor turns around.'],
        ['defne', 'Slow down, both of you. Did either of you hammer yellow wooden pegs last week?'],
        [ismail, 'Yellow? My boundary stone has been grey limestone since my father arrived in 1928.'],
        [hacer, 'There are three fresh yellow stakes by the ridge ditch. I thought İsmail put them in.'],
        ['defne', 'Let me bring my tape out to the ridge. Trees do not move, amca — pegs do.'],
      ]);

      const car = m.car('cloo', m.road('yaylacik_square', 'field_ridge'), { color: '#c8c3b6' });
      await m.enter(car);
      await m.goto(m.road('field_ridge'), {
        r: 12,
        vehicle: car,
        text: 'Drive out to the Yaylacık Ridge Fields to measure the boundary.',
      });

      const pegs = [
        [0, 0, 'Measure the limestone corner stone from the 1978 parcel map.'],
        [10, -5, 'Check the middle yellow survey peg along the ditch.'],
        [-9, 7, 'Inspect the northern peg near the lucerne border.'],
      ];
      for (const [dx, dz, text] of pegs) {
        await m.goto(m.near('field_ridge', dx, dz), {
          r: 3,
          vehicle: false,
          text,
        });
        m.help('Press Interact to log the tape measurement.');
        await m.until(() => G.input.hit('interact'));
      }

      await m.say('defne', 'Limestone corner matches the 1978 book. The middle peg sits two metres off.');
      await m.say('defne', 'Fresh plaster dust on the third stake — someone knocked it in this morning.');
      await m.say('defne', 'A white Dustor with a tripod in the boot just pulled east onto the Çalı road.');
      await m.say('defne', 'If I shout here he will claim a wrong turn. Better catch up down the road.');

      m.objective(`Return to the office car and press ${m.key('enter')} to follow the white Dustor.`);
      await m.enter(car);
      const lookout = m.road({ x: -3555, z: 5383 }, 'cali_industry');
      await m.goto(lookout, {
        r: 18,
        vehicle: car,
        text: 'Catch sight of the surveyor’s white Dustor heading toward Çalı.',
      });
      const ahead = m.road({
        x: lookout.x + Math.sin(lookout.heading) * 38,
        z: lookout.z + Math.cos(lookout.heading) * 38,
      }, 'cali_industry');
      const surveyorCar = m.car('duster', ahead, { color: '#e6e4dc', locked: true });
      m.objective('Tail the surveyor’s white Dustor without letting him spot you.');
      await m.tail(surveyorCar, ['cali_industry'], {
        min: 22,
        max: 115,
      });
      await m.say('defne', 'He pulled into the depot yard in Çalı Sanayi and unrolled a map on the bonnet.');
      await m.say('defne', 'Stay low by the side wall and photograph the parcel sheet before he packs up.');
      m.checkpoint('surveyor_yard');
    }

    const parked = m.car('duster', m.road('cali_industry'), { color: '#e6e4dc', locked: true });
    const kamil = m.ped('m_suit', m.near('cali_industry', 2, 1), {
      name: 'Kamil',
      clip: 'phone',
    });
    m.objective('Photograph the altered parcel plans without alerting the surveyor.');
    const planClock = m.timer(340, 'The surveyor rolled up the parcel map before Defne photographed it.');
    await m.goto(m.near('cali_industry', 8, -8), {
      r: 3,
      vehicle: false,
      text: 'Take cover beside the depot wall overlooking the surveyor’s bonnet.',
    });
    const tip = `Hold ${m.key('crouch')} and press ${m.key('camera')} to photograph the parcel sheet.`;
    m.objective(tip);
    m.help(tip);
    await m.until(() => G.input.down('crouch') && G.input.hit('camera'));

    await m.goto(m.near('cali_industry', -7, -6), {
      r: 3,
      vehicle: false,
      text: 'Move to the other angle to catch the company stamp on the blueprint.',
    });
    const tip2 = `Hold ${m.key('crouch')} and press ${m.key('camera')} to capture the stamp.`;
    m.objective(tip2);
    m.help(tip2);
    await m.until(() => G.input.down('crouch') && G.input.hit('camera'));
    planClock.stop();
    parked.stop();

    await m.say(kamil, 'Tell the buyer I am not moving a fourth peg. If cadastre checks, my stamp is gone.');
    await m.say('defne', 'An access strip off Bursa Yolu. Shift the pegs, wait for a feud, buy cheap.');
    await m.say('defne', 'Even the surveyor looks tired of it. Time to show İsmail and Hacer both photos.');

    const returnCar = m.car('cloo', m.road('cali_industry', 'yaylacik_square'), { color: '#c8c3b6' });
    await m.enter(returnCar);
    await m.goto(m.road('yaylacik_square'), {
      r: 12,
      vehicle: returnCar,
      text: 'Drive back to Yaylacık Square with the photographed plans.',
    });

    const ismailEnd = m.ped('m_old', m.near('yaylacik_square', -2, 2), {
      name: 'İsmail Amca',
      clip: 'idle_fold',
    });
    const hacerEnd = m.ped('f_scarf', m.near('yaylacik_square', 2, 2), {
      name: 'Hacer Teyze',
      clip: 'idle_fold',
    });
    await m.goto(m.near('yaylacik_square', 0, 2), {
      r: 4,
      vehicle: false,
      text: 'Lay out the photographs by the Yaylacık fountain.',
    });
    m.help('Press Interact to show İsmail and Hacer the altered map.');
    await m.until(() => G.input.hit('interact'));

    await m.talk([
      [hacerEnd, 'All winter I blamed his plough while a depot office drew a lorry road across us both.'],
      [ismailEnd, 'And I blamed her ditch. You are a planner, kızım — how do we stop the pegs walking?'],
      ['defne', 'Two honest ways. File the exact 1978 deed line — airtight, though it kinks the lane.'],
      ['defne', 'Or register a joint two-metre stone path so the track stays open and unsellable.'],
      [ismailEnd, 'The deed keeps every tree I planted. The shared path costs us each a metre, forever.'],
      [hacerEnd, 'And the shared path lets the carts and cabs through without looping the hill. Your call.'],
    ]);

    const pick = await m.choice('How should Defne file the Yaylacık boundary?', [
      'File the exact 1978 deeds to seal both plots',
      'Register a shared stone path to keep the village lane open',
    ]);
    const outcome = pick === 0 ? 'deeds' : 'shared';
    m.flag('yaylacik_boundary', outcome);

    if (outcome === 'deeds') {
      await m.talk([
        ['defne', 'Exact 1978 coordinates. Not a centimetre left ambiguous for a depot buyer to squeeze.'],
        [ismailEnd, 'Straight paperwork, crooked cart lane. Still better than concrete on my pears.'],
        [hacerEnd, 'I will bring tea to the fence next week, İsmail. Stay on your side to drink it.'],
      ]);
      G.phone?.message?.(
        'Hacer Teyze',
        'Cadastre clerk stamped the 1978 map today. The white Dustor never came back.',
      );
    } else {
      await m.talk([
        ['defne', 'Mutual easement on the true line. Both names on the lane, so neither can be bought.'],
        [hacerEnd, 'One metre of lucerne for thirty years of quiet? Cheap at the price.'],
        [ismailEnd, 'And drivers will stop grumbling about the hill detour. Come back for pears.'],
      ]);
      G.phone?.message?.(
        'İsmail Amca',
        'Shared stone path is registered, kızım. Taxis and carts are using the shortcut.',
      );
    }
  },
};
