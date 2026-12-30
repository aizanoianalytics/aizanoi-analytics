import { G } from '../../core/g.js';

export default {
  id: 'b01',
  title: 'The Ones Not on the List',
  char: 'kerem',
  chapter: 1,
  after: ['k05'],
  start: 'site_a',
  giver: null,
  reward: 6250,
  date: '2024-11-23',
  hour: 23,
  weather: 'drizzle',
  brief: 'Get the adults sheltering at the building site to safety and find out who needs a room.',

  async run(m) {
    if (!m.from) {
      await m.talk([
        ['defne', 'That\'s light at the roof edge. It isn\'t the work lamp.'],
        ['kerem', 'Call it in. Tell them people live behind that gate.'],
        ['defne', 'I did. Dispatch asked how many.'],
        ['kerem', 'We thought this was temporary housing on paper.'],
        ['baris', 'Some lads sleep there. You don\'t charge for a bed with no wall behind it.'],
        ['defne', 'Is there a clear way out?'],
        ['baris', 'The water end. Don\'t go into the smoke. Shout from the clear side.'],
      ]);

      m.ped('defne', m.near('site_a', 9, 8), { clip: 'phone' });
      G.cam?.shake?.(0.18, 1);
      m.objective('Get the residents away from the smoke to the lit gate.');
      const fire = m.timer(175, 'Smoke cut off the last clear approach before everyone reached the gate.');
      const residents = [
        { dx: 5, dz: 6, name: 'Safiye', model: 'f_adult' },
        { dx: -5, dz: 6, name: 'Levent', model: 'm_worker' },
        { dx: 1, dz: -6, name: 'Ayhan', model: 'm_old' },
      ];
      for (const { dx, dz, name, model } of residents) {
        const verge = m.near('site_a', dx, dz);
        const resident = m.ped(model, verge, {
          name,
          clip: 'wave',
        });
        await m.goto(verge, { r: 2, vehicle: false, text: `Reach ${name} by the clear verge.` });
        m.protect(resident, `${name} did not make it out of the site.`);
        m.help('Press Interact to guide the resident out.');
        await m.until(() => G.input.hit('interact'));
        const gate = m.near('site_a', 9, 8);
        // Defne and the earlier arrivals already occupy the centre of the three-metre gate.
        m.objective(`Keep the path clear while ${name} runs to the lit gate.`);
        await resident.walkTo(gate.x, gate.z, { run: true, stop: 2 });
        await m.goto(gate, { r: 3, vehicle: false, text: `Rejoin ${name} at the lit gate.` });
      }
      fire.stop();
      await m.talk([
        ['baris', 'There were only meant to be two of them after supper.'],
        ['kerem', 'There were three. You can tell that story any way you like now; there still were three.'],
        ['defne', 'Nobody goes back. If there\'s a bag in there, it can learn to live on its own.'],
        ['baris', 'It isn\'t a bag. Never mind. You\'re right about the bag.'],
      ]);
      await m.talk([
        ['defne', 'I can give the crew three names and the side they came out on. That will do for now.'],
        ['baris', 'One of them was going to put the kettle on. He keeps telling me that.'],
        ['kerem', 'Let him. We can get him a kettle that belongs in the room.'],
        ['defne', 'And tonight we find out how many people are being put up like this.'],
      ]);

      m.checkpoint('all_at_the_gate');
    }

    await m.goto(m.near('site_a', 9, 8), {
      vehicle: false,
      text: 'Get the people at the gate ready to leave.',
    });
    const van = m.car('minibus', m.road('site_a', 'teahouse'), {
      color: '#d6d5c8',
    });
    m.protect(van, 'The shelter van was lost before the residents reached a warm room.');
    const shelter = [
      m.ped('f_adult', m.near('site_a', 9, 7), {
        name: 'Safiye',
        clip: 'idle_fold',
      }),
      m.ped('m_worker', m.near('site_a', 10, 8), {
        name: 'Levent',
      }),
      m.ped('m_old', m.near('site_a', 8, 8), {
        name: 'Ayhan',
      }),
    ];
    await m.talk([
      ['nermin', 'Rıfat has tea. I have blankets and no time to ask why there were beds on a site.'],
      ['defne', 'We have three names. If they agree, can your rota be an actual list for rehousing?'],
      ['nermin', 'Not in the building group. The names live where I live.'],
      ['kerem', 'The man at the gate wanted them sent straight back to work.'],
      ['baris', 'He doesn\'t live where he works. It gives him a funny idea of time.'],
    ]);

    await m.enter(van);
    for (const [i, person] of shelter.entries()) {
      m.protect(person, 'A resident was lost after leaving the fire site.');
      await person.enter(van, i + 1);
    }
    await m.goto(m.road('teahouse'), {
      vehicle: van,
      r: 9,
      text: 'Drive the residents to the teahouse.',
    });
    await m.until(() => Math.abs(van.speed) < 0.65);
    for (const person of shelter) person.leave();
    await m.goto('teahouse', {
      vehicle: false,
      text: 'Count everybody inside with Nermin.',
    });

    const tenant_list = await m.choice('How should Nermin record who needs housing?', [
      'Keep a confidential list of names with permission',
      'Record the headcount; keep names off the list',
    ]) === 0;
    m.flag('tenant_list', tenant_list);
    if (tenant_list) {
      await m.talk([
        ['nermin', 'Ask them one by one. People say yes to a room when they mean yes to a blanket.'],
        ['defne', 'I will. And I\'ll show each of them what goes on the page.'],
      ]);
    } else {
      await m.talk([
        ['nermin', 'Three adults, three blankets, three cups. No names unless they bring them to me.'],
        ['defne', 'We can protect them tonight that way. It will be harder to prove it later.'],
      ]);
    }
    await m.talk([
      ['rifat', 'Take the tea before you get any colder. If you discuss the price, you can pay it.'],
      ['kerem', 'I don\'t think I\'m shaking from cold.'],
      ['rifat', 'Take it with both hands, then. That\'s what the small glass is for.'],
    ]);
  },
};
