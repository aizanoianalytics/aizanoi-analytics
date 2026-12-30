import { G } from '../../core/g.js';

export default {
  id: 's03',
  side: true,
  title: 'The Wrestler’s Belt',
  char: 'kerem',
  after: ['k04'],
  start: 'cali_tea',
  giver: 'zafer',
  reward: 4750,
  brief: 'Trace the pawned Çalı oil-wrestling belt through three hands and learn why it was pledged.',

  async run(m) {
    if (!m.from) {
      const hakki = m.ped('m_old2', m.near('cali_tea', 2, 1), {
        name: 'Hakkı Usta',
        clip: 'idle_fold',
      });
      await m.talk([
        ['zafer', 'Drink your tea slowly, Kerem. Çalı’s wrestling belt walked out of its cupboard.'],
        [hakki, 'Not gold, mind you. Hammered brass with every winner’s name since 1964.'],
        ['kerem', 'Someone broke the glass?'],
        [hakki, 'Worse — they used a key and shut the catch behind them. Rumour says it was pawned.'],
        ['zafer', 'Start on the square. Nothing leaves Çalı without a grocer or barber seeing it.'],
      ]);
      if (G.state.flags.yaylacik_boundary === 'shared') {
        await m.say(hakki, 'At least Yaylacık’s lane is calm since Defne put their stone path on paper.');
      } else if (G.state.flags.yaylacik_boundary === 'deeds') {
        await m.say(hakki, 'Yaylacık fences its deeds to the centimetre, and our cupboard goes light.');
      }

      const muzaffer = m.ped('m_shop', m.near('cali_grocer', -2, 0), {
        name: 'Muzaffer',
        clip: 'idle_fold',
      });
      await m.goto('cali_grocer', {
        r: 4,
        vehicle: false,
        text: 'Ask at the Village Square Grocer about who left with a heavy bundle.',
      });
      await m.talk([
        [muzaffer, 'A club lad carried something wrapped in a thick grey jumper past my crates at dusk.'],
        ['kerem', 'Running?'],
        [muzaffer, 'No. Walking like a man carrying his uncle’s bad news. Ask Kadir at the barber’s.'],
      ]);

      const kadir = m.ped('m_adult', m.near('cali_barber', 1, -2), {
        name: 'Kadir',
        clip: 'talk',
      });
      await m.goto('cali_barber', {
        r: 4,
        vehicle: false,
        text: 'Check with Kadir outside Köşe Barber.',
      });
      await m.talk([
        [kadir, 'A sanayi loan broker took a brass belt as security yesterday. Cash on a seven-day slip.'],
        ['kerem', 'Do you know who introduced them?'],
        [kadir, 'Sefa knows. He is up at the wrestling ground oiling his shoulders. Good luck asking him.'],
      ]);

      await m.goto('wrestling_ground', {
        r: 5,
        vehicle: false,
        text: 'Walk or drive up to the Çalı Wrestling Ground and meet Sefa.',
      });
      const sefa = m.ped('m_young2', m.near('wrestling_ground', 2, 2), {
        name: 'Sefa',
        clip: 'idle_fold',
      });
      await m.talk([
        [sefa, 'You came all the way from Ataevler to ask for a village lad’s name?'],
        ['kerem', 'I came to bring back the 1964 belt before Hakkı Usta’s blood pressure finds a roof.'],
        [sefa, 'Names are not given on dry pavement, abi. Step onto the grass with me first.'],
        ['kerem', 'In my jeans?'],
        [sefa, 'Win or eat grass, I just want to see if you stay on your feet when someone leans.'],
      ]);
      sefa.remove();

      m.objective('Wrestle Sefa on the Çalı grass to earn the broker’s trail.');
      const bout = await m.minigame('wrestling', {
        stake: 0,
        difficulty: 1,
        opponent: 'Sefa',
        tier: 0,
      });
      const sefaAfter = m.ped('m_young2', m.near('wrestling_ground', 2, 2), {
        name: 'Sefa',
        clip: 'nod',
      });
      if (bout.won) {
        await m.talk([
          [sefaAfter, 'Fair throw, abi. You grip like a man who carries five floors of groceries.'],
          ['kerem', 'Six jars of jam last May. Now who has the belt?'],
        ]);
      } else {
        await m.talk([
          [sefaAfter, 'You tasted grass and did not bolt. More honest than half the spectators.'],
          ['kerem', 'My shirt is now waterproof. Who has the belt?'],
        ]);
      }
      await m.talk([
        [sefaAfter, 'The broker’s nephew Yavuz is driving it out through the back lanes in a grey Lineo.'],
        [sefaAfter, 'He has a buyer waiting past Mehmetçik Parkı. Take my cousin’s Taurus by the gate.'],
      ]);
      m.checkpoint('belt_on_the_move');
    }

    if (m.from !== 'belt_recovered') {
      const chaseStart = m.road('wrestling_ground', 'founder_tomb');
      const car = m.car('taurus', chaseStart, { color: '#b89f6d' });
      const ahead = m.road({
        x: chaseStart.x + Math.sin(chaseStart.heading) * 24,
        z: chaseStart.z + Math.cos(chaseStart.heading) * 24,
      }, 'founder_tomb');
      const brokerCar = m.car('lineo', ahead, { color: '#46525c', locked: true });
      m.objective('Get into Sefa’s cousin’s Taurus by the gate.');
      await m.enter(car);
      m.protect(car, 'The borrowed Taurus broke down during the lane chase.');
      m.objective('Cut off Yavuz’s Lineo through the Çalı village lanes.');
      const chaseClock = m.timer(260, 'Yavuz slipped out onto the main road with the belt.');
      await m.chase(brokerCar, ['founder_tomb', 'cali_safehouse', 'cali_bakery', 'mehmetcik_park'], {
        catch: true,
        dist: 12,
        giveUp: 240,
      });
      chaseClock.stop();
      brokerCar.stop();

      const stopSpot = m.near(brokerCar.pos, 3, 2);
      const yavuz = m.ped('m_hoodie', stopSpot, {
        name: 'Yavuz',
        clip: 'hands_up',
      });
      await m.goto(stopSpot, {
        r: 4,
        vehicle: false,
        text: 'Confront Yavuz beside his stopped Lineo.',
      });
      await m.talk([
        [yavuz, 'All right, stop! My uncle lent four thousand against it, I am only shifting it!'],
        ['kerem', 'Look at the names, brother. Sixty years of Çalı winners — nobody touches it.'],
        [yavuz, 'Then who signed the slip? He walked in with it wrapped in his own jumper!'],
        ['kerem', 'Hand me the belt and pawn ticket. Your uncle can settle with the club directly.'],
      ]);
      m.help('Press Interact to take the belt and read the pawn ticket.');
      await m.until(() => G.input.hit('interact'));
      await m.talk([
        ['kerem', 'Turgut. Hakkı Usta’s own nephew signed it.'],
        ['zafer', 'He goes up to Çalık Halil Dede Tomb whenever he cannot explain himself.'],
      ]);
      m.checkpoint('belt_recovered');
    }

    await m.goto('founder_tomb', {
      r: 5,
      vehicle: false,
      text: 'Find Turgut up by the Çalık Halil Dede Tomb.',
    });
    const turgut = m.ped('m_worker', m.near('founder_tomb', 2, 2), {
      name: 'Turgut',
      clip: 'lean_rail',
    });
    await m.talk([
      [turgut, 'I know. You have the ticket. I was going to redeem it out of Friday’s overtime.'],
      ['kerem', 'Four thousand for what?'],
      [turgut, 'The shed roof split right over the kispet bags. The plumber wanted cash before rain.'],
      [turgut, 'Hakkı Usta hates asking the café for cash, so I hoped nobody would check till June.'],
      ['kerem', 'Brass is cheap, Turgut. Letting your uncle think a neighbour robbed him is not.'],
      [turgut, 'Come down with me, abi. Alone I will talk myself straight into a ditch.'],
    ]);
    turgut.follow(G.player);

    await m.goto('cali_tea', {
      r: 4,
      vehicle: false,
      text: 'Return the belt and Turgut to Hakkı Usta at Çınaraltı Coffeehouse.',
    });
    const turgutSpot = m.near('cali_tea', 0, 2);
    await turgut.walkTo(turgutSpot.x, turgutSpot.z, { run: true });
    const hakkiEnd = m.ped('m_old2', m.near('cali_tea', 2, 1), {
      name: 'Hakkı Usta',
      clip: 'idle_fold',
    });
    const zaferEnd = m.ped('zafer', m.near('cali_tea', -2, 1), {
      clip: 'idle',
    });
    m.help('Press Interact to set the belt back on Hakkı Usta’s table.');
    await m.until(() => G.input.hit('interact'));
    await m.talk([
      [turgut, 'Uncle, the roof leaked over the leather gear. I pledged the belt for a week.'],
      [hakkiEnd, 'You trusted a pawnbroker with sixty years of names instead of telling the café?'],
      [hakkiEnd, 'Next time a tile breaks, tell me while it is dry. And fix the latch yourself.'],
      [zaferEnd, 'I told him you would keep him on tea duty for a month.'],
      [hakkiEnd, 'Two months. You drink fast, Zafer.'],
      ['kerem', 'Put the kettle back on, then. My jeans still smell of olive oil.'],
    ]);
  },
};
