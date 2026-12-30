import { G } from '../../core/g.js';

export default {
  id: 'k08',
  title: 'One Missing Machine',
  char: 'kerem',
  chapter: 2,
  after: ['b03'],
  start: 'garage',
  giver: 'zafer',
  reward: 5875,
  date: '2025-05-24',
  hour: 11,
  weather: 'fair',
  brief: 'Trace a stolen excavator’s loaded carrier and drive the whole consignment back with its docket.',

  async run(m) {
    if (!m.from) {
      await m.talk([
        ['zafer', 'Someone has stolen an excavator.'],
        ['kerem', 'Has anyone looked in the only place you can park an excavator?'],
        ['zafer', 'It was on its way there. Nobody stole it out of a handbag.'],
        ['cengiz', 'The hired machine belongs to a man who charges me when it rains. Find the carrier.'],
        ['kerem', 'Are you paying the fuel?'],
        ['zafer', 'I\'d like an answer before I see what a full tank costs on the lorry.'],
        ['cengiz', 'If you bring the lorry back in one piece I will pay even for the bit you spill.'],
      ]);

      await m.goto('fuel', {
        vehicle: false,
        text: 'Check the carrier’s last recorded fuel stop.',
      });
      m.help('Press Interact to compare the receipt and the hire docket.');
      await m.until(() => G.input.hit('interact'));
      await m.talk([
        ['kerem', 'The receipt says one vehicle. The hire docket says two.'],
        ['zafer', 'The one on the back doesn\'t stop for fuel. Write that down if it helps.'],
        ['kerem', 'The same man filed a collection slip at the yard. The slip says the machine left empty.'],
        ['zafer', 'There may be no way to write that down that helps him.'],
      ]);

      const scout = m.car('taurus', m.road('fuel'), {
        color: '#988a78',
      });
      await m.enter(scout);
      const carrier = m.car('kamyon', m.road(m.near('factory_gate', 65, -25), 'scrapyard'), {
        color: '#a89160',
        locked: true,
      });
      const lane = m.road({ x: -776, z: 1222 }, 'scrapyard'); // a stone's throw behind it, in the same lane
      await m.goto({ x: lane.x, z: lane.z }, {
        r: 6,
        vehicle: scout,
        text: 'Reach the lookout before the carrier leaves the gate.',
      });
      m.objective('Stay behind the loaded carrier until the yard stops it.');
      // Round the estate without ever turning back: the player never meets it head on.
      await m.tail(carrier, ['warehouse'], {
        min: 25,
        max: 110,
      });
      await m.goto('scrapyard', {
        vehicle: false,
        text: 'Show the hire docket to the scrapyard gatekeeper on foot.',
      });
      m.help('Press Interact to put the carrier’s paperwork on hold.');
      await m.until(() => G.input.hit('interact'));
      await m.talk([
        ['selma', 'Don\'t touch anything on the load. The yard is releasing the carrier on the owner\'s instructions.'],
        ['kerem', 'Can I drive it?'],
        ['selma', 'You\'re the first person today who has asked me that before driving it.'],
        ['cengiz', 'Does it still have the attachment?'],
        ['kerem', 'The one that digs, yes. The one that says who owns it is less convincing.'],
      ]);
      m.checkpoint('carrier_released');
    }

    const recovered = m.car('kamyon', m.road('scrapyard'), {
      color: '#a89160',
      locked: false,
    });
    await m.talk([
      ['selma', 'The load and the seal stay as they are. The hire owner meets you at the site.'],
      ['kerem', 'Is he the owner of the machine or the paperwork?'],
      ['selma', 'It\'s nice that you made that two questions.'],
      ['cengiz', 'The truck is long. You turn one corner and the back carries on looking at the last one.'],
      ['zafer', 'That\'s one of my debts. The other two turn together.'],
    ]);

    await m.enter(recovered);
    m.protect(recovered, 'The recovered carrier was wrecked before the hire company could receive its excavator.');
    m.objective('Deliver the recovered carrier through the industrial weigh point.');
    const returnDue = m.timer(620, 'The hire agent shut the receiving gate before the recovered excavator arrived.');
    const leg = [
      ['industry', 'Take the carrier through the industrial weigh point.'],
      ['underpass', 'Stop and confirm the load seal at the pull-off.'],
      ['site_b', 'Park the carrier inside the receiving gate.'],
    ];
    for (const [place, text] of leg) {
      await m.goto(m.road(place), {
        r: 10,
        vehicle: recovered, text,
      });
      m.help('Come to a complete stop at the check point.');
      await m.until(() => Math.abs(recovered.speed) < 0.55);
      await m.wait(1.5);
    }
    returnDue.stop();
    await m.goto('site_b', {
      vehicle: false,
      text: 'Find the hire agent and Selma outside the work lane.',
    });
    m.help('Press Interact to sign over the undisturbed load.');
    await m.until(() => G.input.hit('interact'));
    await m.talk([
      ['cengiz', 'The excavator was supposed to clear a site with nobody in it. Sound familiar?'],
      ['kerem', 'You don\'t have another list with nobody on it, do you?'],
      ['cengiz', 'It seems I do. How many mistakes would you allow a man before you call it his method?'],
      ['selma', 'I wouldn\'t start with a number. I\'d start with the person who signed this.'],
      ['zafer', 'When you\'ve all finished starting, I\'d like my bit of petrol.'],
    ]);
  },
};
