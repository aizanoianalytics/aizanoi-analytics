import { G } from '../../core/g.js';

export default {
  id: 's01',
  side: true,
  title: 'Reel Four',
  char: 'kerem',
  after: ['k04'],
  start: 'cali_square',
  giver: 'oguz',
  reward: 4250,
  brief: 'Find the missing fourth reel of 1934’s Çalı film before the village screening starts.',

  async run(m) {
    let van;
    if (!m.from) {
      const fehmi = m.ped('m_old', m.near('cali_square', 3, 2), {
        name: 'Fehmi Usta',
        clip: 'fix',
      });
      await m.talk([
        ['oguz', 'Three hundred chairs under a plane tree and we are short of the ending.'],
        ['kerem', 'Which film is it?'],
        [fehmi, 'Aysel, Bataklı Damın Kızı. Filmed right here in Çalı in the summer of 1934.'],
        ['oguz', 'Half the village had a grandfather walking past the camera with an ox cart.'],
        [fehmi, 'The restored copy comes in four tins. Reel Four got loaded on the chair van.'],
        ['kerem', 'And the chair van went where?'],
        [fehmi, 'Down to Çalı Sanayi. A scrap man bought the loose tins off the yard rack.'],
      ]);
      if (G.state.flags.yaylacik_boundary === 'shared') {
        await m.say(fehmi, 'At least the Yaylacık track is open since your friend settled the pegs.');
      } else if (G.state.flags.yaylacik_boundary === 'deeds') {
        await m.say(fehmi, 'The Yaylacık lane is fenced tight now, so stay on the sanayi road.');
      }

      van = m.car('dobla', m.road('cali_square'), { color: '#d8d3c5' });
      await m.enter(van);
      await m.goto(m.road('cali_industry'), {
        r: 12,
        vehicle: van,
        text: 'Drive to Çalı Industrial Zone to find the scrap dealer.',
      });
      const rustem = m.ped('m_worker', m.near('cali_industry', 3, -2), {
        name: 'Rüstem',
        clip: 'idle_fold',
      });
      await m.goto(m.near('cali_industry', 3, -2), {
        r: 4,
        vehicle: false,
        text: 'Talk to Rüstem at the scrap yard on foot.',
      });
      await m.talk([
        [rustem, 'If you want scrap aluminium, take a ticket. If you want film, you are ten minutes late.'],
        ['kerem', 'Did you weigh a 1934 print by the kilo?'],
        [rustem, 'I smelled vinegar when I prised the lid. I am a scrap dealer, not an arsonist.'],
        [rustem, 'Talat from the wedding hall saw Çalı 1934 on the lid and swapped me a kettle.'],
        ['kerem', 'Why would a wedding hall want a ninety-year-old village drama?'],
        [rustem, 'He thought it was old clarinet tapes. Check the slip on my bench if you doubt me.'],
      ]);
      m.help('Press Interact to read the swap note on Rüstem’s bench.');
      await m.until(() => G.input.hit('interact'));

      await m.enter(van);
      await m.goto(m.road('cali_garage'), {
        r: 12,
        vehicle: van,
        text: 'Head down to Talat’s wedding hall yard near Çalı Auto Service.',
      });
      const talat = m.ped('m_suit', m.near('cali_garage', 3, 2), {
        name: 'Talat',
        clip: 'phone',
      });
      await m.goto(m.near('cali_garage', 3, 2), {
        r: 4,
        vehicle: false,
        text: 'Speak to Talat before the convoy leaves.',
      });
      await m.talk([
        [talat, 'Look, I have four pots of keşkek on the burner and a groom who lost his tie.'],
        ['kerem', 'We just need the round tin with Çalı 1934 on the lid.'],
        [talat, 'I held it up to a bulb. No halay, just muddy boots and a plane tree.'],
        ['kerem', 'That is the ending of the film, abi. Where is it?'],
        [talat, 'A collector in a dark Fluans paid me two thousand and drove out toward the park.'],
        ['oguz', 'He is heading for the plain road. Catch him before he hits Ahıska Caddesi.'],
      ]);
      m.checkpoint('collector_spotted');
    }

    const startLane = m.road('cali_garage', 'mehmetcik_park');
    if (!van || van.gone) van = m.car('dobla', startLane, { color: '#d8d3c5' });
    const ahead = m.road({
      x: startLane.x + Math.sin(startLane.heading) * 26,
      z: startLane.z + Math.cos(startLane.heading) * 26,
    }, 'mehmetcik_park');
    const buyerCar = m.car('fluans', ahead, { color: '#32485c', locked: true });
    await m.enter(van);
    m.protect(van, 'The festival van was wrecked before Kerem could recover Reel Four.');
    m.objective('Catch up to the collector’s Fluans before he leaves the Çalı road.');
    const pursuitClock = m.timer(260, 'The collector reached the main highway with Reel Four.');
    await m.chase(buyerCar, ['mehmetcik_park', 'field_east', 'fuel_cali_road'], {
      catch: true,
      dist: 12,
      giveUp: 240,
    });
    pursuitClock.stop();
    buyerCar.stop();

    const stopSpot = m.near(buyerCar.pos, 3, 2);
    const orhan = m.ped('m_suit', stopSpot, {
      name: 'Orhan',
      clip: 'hands_up',
    });
    await m.goto(stopSpot, {
      r: 4,
      vehicle: false,
      text: 'Step out and talk to the collector beside his car.',
    });
    await m.talk([
      [orhan, 'Easy, young man. I bought that tin legally to keep it out of a furnace.'],
      ['kerem', 'Nobody is burning it. Three hundred people are sitting on Çalı square waiting for it.'],
      [orhan, 'Wait — Fehmi’s festival? The print is actually screening tonight?'],
      ['kerem', 'All three reels are threaded. Without Reel Four the heroine never gets home.'],
      [orhan, 'Take it. Keep it flat on the seat. And tell Fehmi I want a chair near the back.'],
    ]);
    m.help('Press Interact to secure the film tin in the van.');
    await m.until(() => G.input.hit('interact'));
    orhan.play('nod', { loop: false });

    await m.enter(van);
    const returnClock = m.timer(175, 'The village screening closed before Reel Four arrived.');
    await m.goto(m.road('cali_square'), {
      r: 12,
      vehicle: van,
      text: 'Bring Reel Four back to Çalı Square undamaged before the screening.',
    });
    returnClock.stop();
    if (van.health < 50) {
      m.fail('Heavy knocks rattled the reel tin loose before it reached the projector.');
    }

    const fehmiEnd = m.ped('m_old', m.near('cali_square', 3, 2), {
      name: 'Fehmi Usta',
      clip: 'wave',
    });
    const oguzEnd = m.ped('oguz', m.near('cali_square', -2, 3), {
      clip: 'idle',
    });
    await m.goto(m.near('cali_square', 3, 2), {
      r: 4,
      vehicle: false,
      text: 'Hand Reel Four to Fehmi Usta at the projector stand.',
    });
    m.help('Press Interact to hand over Reel Four.');
    await m.until(() => G.input.hit('interact'));
    await m.talk([
      [fehmiEnd, 'Not even a dent on the rim. You drive better than my cousin, and he owns a hearse.'],
      ['kerem', 'The collector asked for a chair near the back.'],
      [oguzEnd, 'Save him two seats. Anybody who rescues a reel from scrap earns a glass of tea.'],
    ]);

    const scr = G.world?.west?.screen ?? m.place('cali_square');
    const ry = scr.heading ?? 0;
    const fx = Math.sin(ry);
    const fz = Math.cos(ry);
    const rx = Math.cos(ry);
    const rz = -Math.sin(ry);
    // The village on its plastic chairs; two latecomers stand behind them.
    const chairs = G.world?.west?.chairs ?? [];
    const crowd = ['f_old', 'm_old2', 'f_scarf', 'm_young', 'f_young', 'm_old', 'f_adult', 'm_adult']
      .flatMap((model, i) => {
        const seat = chairs[(i * 5 + 1) % (chairs.length || 1)];
        return seat ? [m.ped(model, { x: seat.x, z: seat.z }, { heading: seat.heading, clip: 'sit' })] : [];
      });
    for (const [model, side] of [['f_young', -1.6], ['m_worker', 1.6]]) {
      const p = m.near({ x: scr.x + rx * side + fx * 10.2, z: scr.z + rz * side + fz * 10.2 }, 0, 0);
      crowd.push(m.ped(model, p, { heading: ry + Math.PI, clip: 'idle' }));
    }
    const sy = G.world?.height?.(scr.x, scr.z) ?? 0;
    await m.scene(async (c) => {
      c.put(fehmiEnd, m.near({ x: scr.x + fx * 2.6 + rx * 2.6, z: scr.z + fz * 2.6 + rz * 2.6 }, 0, 0));
      c.put(oguzEnd, m.near({ x: scr.x + fx * 6.6, z: scr.z + fz * 6.6 }, 0, 0));
      await c.shot({
        from: [scr.x + fx * 10.2 + rx * 2, sy + 3.2, scr.z + fz * 10.2 + rz * 2],
        to: [scr.x + fx * 9 - rx * 0.6, sy + 2.7, scr.z + fz * 9 - rz * 0.6],
        look: [scr.x, sy + 2.2, scr.z],
        fov: 46,
        seconds: 3.4,
        ease: 'smooth',
      });
      await c.say(fehmiEnd, 'Quiet under the plane tree, gali — Reel Four is on the spool.');
      await c.say(oguzEnd, 'Listen to that. Nobody coughs when their grandfather’s gait walks past.');
      crowd[0].play('nod', { loop: false });
    });
  },
};
