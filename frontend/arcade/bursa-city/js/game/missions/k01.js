import { G } from '../../core/g.js';

export default {
  id: 'k01',
  title: 'Fifth Floor, No Lift',
  char: 'kerem',
  chapter: 1,
  after: [],
  start: 'kerem_home',
  giver: 'nermin',
  reward: 3750,
  date: '2024-05-11',
  hour: 17.2,
  weather: 'fair',
  brief: 'Take Nermin’s parcel upstairs. There is no lift and there absolutely will not be a lift.',

  async run(m) {
    if (!m.from) {
      await m.talk([
        ['nermin', 'The app says doorstep. We have five doorsteps. Start with the top one.'],
        ['kerem', 'Is it a doorstep if you need a supply line?'],
        ['nermin', 'It is if I put it on the invoice. Take this envelope as well.'],
        ['munevver', 'Is that him? If it is him, tell him I heard that.'],
        ['kerem', 'That will be the fifth-floor intercom.'],
        ['nermin', 'No. That\'s your grandmother opening her window. The intercom is on my list.'],
      ]);

      await m.goto('bakery', {
        vehicle: false,
        text: 'Collect the parcel from the bakery counter.',
      });
      await m.talk([
        ['kerem', 'Why is my name on this in pencil?'],
        ['nermin', 'Pencil is for people who might say no. You have until I find a pen.'],
      ]);

      await m.carry(1, 'bakery', 'kerem_home', 'Carry the parcel to the stairwell without opening it.');
      const stairs = await m.stairs('kerem_home', { load: 'box' });
      const host = m.ped('munevver', stairs.flat(5, 1));
      m.help('Walk up. The parcel needs both hands.');
      const ascent = m.timer(210, 'Münevver went to her appointment before the parcel reached her.');
      const flights = [
        { floor: 'first', who: 'nermin', line: 'Keep it off the banister. It has just been made sticky in an official capacity.' },
        { floor: 'second', who: 'kerem', line: 'At the barracks someone would have told me this was good for me.' },
        { floor: 'third', who: 'munevver', line: 'If you see the second-floor mat, bring it. The wind has promoted it again.' },
        { floor: 'fourth', who: 'kerem', line: 'I could have delivered to the window if you had put the kettle on a rope.' },
        { floor: 'fifth', who: 'munevver', line: 'Wipe your feet. I can hear you thinking about not wiping them.' },
      ];
      let reached = 0;
      let said = null;
      for (const { floor, who, line } of flights) {
        await stairs.climb(++reached, `Carry the parcel up to Münevver’s flat. Next: ${floor} floor.`);
        if (reached === 5) ascent.stop();
        // Whoever is still talking does not hold up the next flight.
        await said;
        said = m.say(who, line);
        said.catch(() => {});
      }
      await m.goto(host.pos, { r: 1.7, vehicle: false, marker: false, text: 'Hand the parcel to Münevver.' });
      await said;
      await m.talk([
        ['munevver', 'Put it on the table, not in my hands. I want both hands free when I complain.'],
        ['kerem', 'There are six jars in it. Did you order six jars?'],
        ['munevver', 'I ordered two. Your grandfather ordered the other four in 1991. We are still catching up.'],
      ]);
      stairs.drop();
      await stairs.leave();
      host.remove();
      m.checkpoint('the_landing');
    }

    await m.talk([
      ['munevver', 'The mat is not ours, by the way. Let the second floor have one nice thing.'],
      ['kerem', 'There was a separate envelope. No sender. Someone put a note under the flap.'],
      ['munevver', 'Your grandfather put the deed in a biscuit tin. Always buy biscuits with a good lid.'],
      ['nermin', 'Don\'t peel anything. Read the note on the outside.'],
      ['kerem', '\'Leave with the flat owner. A thousand lira to the messenger if the owner rings tonight.\''],
      ['munevver', 'Is that what my phone call is worth? I\'ve been giving them away.'],
      ['nermin', 'If I log the wording, we can see who else got one. One flat at a time adds up fast now.'],
      ['kerem', 'And if she wants to ring them?'],
      ['nermin', 'She can ring them. I\'d like her to know who\'s paying you first.'],
    ]);

    const held_offer = await m.choice('Where does the sealed offer go?', [
      'Leave it with Nermin to log; decline the fee',
      'Leave it with Münevver and take the messenger fee',
    ]) === 0;
    m.flag('held_offer', held_offer);
    if (held_offer) {
      await m.talk([
        ['nermin', 'I\'ll copy the outside only. The contents are hers.'],
        ['munevver', 'How comfortably you say \'only\'. Give me a receipt.'],
        ['kerem', 'May I also have a receipt for refusing money? It hardly ever happens.'],
      ]);
    } else {
      m.pay(1000, 'Messenger fee');
      await m.talk([
        ['munevver', 'Put the money in your pocket where I can\'t see it.'],
        ['kerem', 'I can put it towards the stairs.'],
        ['nermin', 'The stairs won\'t take it. I asked.'],
      ]);
    }

    await m.talk([
      ['munevver', 'While you are down there, check which address they wrote on the bread crate.'],
      ['kerem', 'Do you think they are buying the bakery as well?'],
      ['munevver', 'I think the man who wrote the address has been wrong for six years.'],
      ['nermin', 'If it says Flat Five, bring the bread. If it says Floor Five, bring the pencil.'],
    ]);

    await m.goto('old_market', {
      vehicle: false,
      text: 'Return the empty carrier by the old market site.',
    });
    await m.talk([
      ['kerem', 'Do you want to know what they\'re offering?'],
      ['munevver', 'I know what I have. That\'s the part I want them to learn.'],
      ['nermin', 'Tomorrow, if anyone asks, the block is not for sale. Individual residents may be.'],
      ['kerem', 'Did you mean flats?'],
      ['nermin', 'I would have said flats.'],
    ]);

    m.objective(`Press ${m.key('interact')} to hand back the carrier.`);
    m.help('Press Interact to return the carrier.');
    await m.until(() => G.input.hit('interact'));
    await m.talk([
      ['munevver', 'And buy bread. Something that has to be eaten rather than filed.'],
    ]);
  },
};
