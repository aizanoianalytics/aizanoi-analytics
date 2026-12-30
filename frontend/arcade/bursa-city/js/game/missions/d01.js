import { G } from '../../core/g.js';

export default {
  id: 'd01',
  title: 'The Man Who Never Looks Up',
  char: 'defne',
  chapter: 1,
  after: ['k02'],
  start: 'defne_office',
  giver: null,
  reward: 4500,
  date: '2024-06-05',
  hour: 11,
  weather: 'fair',
  brief: 'Follow the repeat buyer and identify who collects his envelopes.',

  async run(m) {
    const arcade = m.near('mall', -65, 0);
    if (!m.from) {
      await m.talk([
        ['defne', 'He bought a flat yesterday. This morning he asked me which floor it was on.'],
        ['cengiz', 'People buy off plan all the time.'],
        ['defne', 'That block hasn\'t been off plan since 1990.'],
        ['cengiz', 'We were optimistic in 1990. Half the concrete was optimistic.'],
        ['defne', 'Is that why he wants the plans and not the keys?'],
        ['cengiz', 'Good question. Try it after he\'s paid.'],
      ]);

      await m.goto(arcade, {
        vehicle: false,
        text: 'Spot the buyer at the retail park’s shop entrance.',
      });
      m.checkpoint('the_entrance');
    }

    if (m.from !== 'the_handoff') {
      const buyer = m.ped('m_suit', m.near(arcade, 17, 0), {
        name: 'The buyer',
        clip: 'phone',
      });
      await m.talk([
        ['volkan', 'Same handwriting every week, different name on the envelope.'],
        ['defne', 'Are you reading your customers\' envelopes?'],
        ['volkan', 'I print the labels. It\'s a machine with a queue, not a confessional.'],
        ['defne', 'Call if he doubles back.'],
        ['volkan', 'A voice note means he doubled back. If it starts with a sigh, it\'s the printer.'],
      ]);

      m.objective('Follow the buyer without crowding him or losing sight of him.');
      m.help('Keep between 10 and 36 metres from the buyer.');
      const window = m.timer(175, 'The buyer made the collection before Defne could see where he went.');
      await m.tail(buyer, [m.near('mall', -30, 8), m.near('mall', 12, 12)], {
        min: 10,
        max: 36,
      });
      window.stop();
      await m.talk([
        ['defne', 'Thick envelope in. Thin envelope out.'],
        ['volkan', 'You\'ve just described all correspondence with my landlord.'],
        ['defne', 'No keys. A set of plans would be bigger than that.'],
        ['volkan', 'Could be a receipt. People who buy half a street buy envelopes in bulk.'],
      ]);

      await m.goto('carpark_roof', {
        vehicle: false,
        text: 'Find the higher vantage point at the retail park.',
      });
      m.help('Press Interact to save the saloon’s registration on Defne’s phone.');
      await m.until(() => G.input.hit('interact'));
      await m.talk([
        ['defne', 'He\'s stayed in the footwell of the car for almost a minute.'],
        ['volkan', 'Is he ill?'],
        ['defne', 'He\'s changing folders. I can see the corner.'],
      ]);
      m.checkpoint('the_handoff');
    }

    await m.goto(m.near('mall', -10, 28), {
      vehicle: false,
      text: 'Take up position near the retail park’s car exit.',
    });
    // Both cars leave on the outbound carriageway. The service lane doubles back past Defne.
    const handoff = m.road({ x: 10, z: -560 });
    const saloon = m.car('lineo', m.road({ x: 268, z: -833 }, handoff), {
      color: '#837f72',
      locked: true,
    });
    await m.talk([
      ['volkan', 'Was there a company on the flap?'],
      ['defne', 'A batch number. Five hundred envelopes, no company name.'],
      ['volkan', 'Rich people need an awful lot of paper to be discreet.'],
      ['defne', 'Stand by. He\'s leaving.'],
    ]);

    const own = m.car('cloo', m.road({ x: 303, z: -871 }, handoff), {
      color: '#5f7f8c',
    });
    m.objective('Get into the office car.');
    await m.enter(own);
    m.objective('Shadow the saloon to the handoff.');
    m.help('Keep between 24 and 100 metres from the saloon.');
    await m.tail(saloon, [handoff], {
      min: 24,
      max: 100,
    });
    await m.talk([
      ['defne', 'He\'s taking the lane to the estate. Only one gate down there has a guard.'],
      ['volkan', 'Then stop following him and start arriving.'],
    ]);
    await m.goto('factory_gate', {
      vehicle: false,
      text: 'Drive to the factory gate and approach it on foot.',
    });
    m.help('Press Interact to note the parcel number on the public collection board.');
    await m.until(() => G.input.hit('interact'));
    await m.talk([
      ['defne', 'The parcel number is on the board. Recipient says he\'s buying as an individual.'],
      ['volkan', 'A very individual person with a staffed gate.'],
      ['defne', 'There\'s a second number. Cooperative eight, completed 1988.'],
      ['volkan', 'Is that yours?'],
      ['defne', 'It could be anybody\'s. That\'s rather the problem.'],
    ]);

    await m.goto('defne_office', {
      vehicle: false,
      text: 'Compare the number with the office valuation file.',
    });
    await m.talk([
      ['cengiz', 'You look like a woman who\'s found a higher asking price.'],
      ['defne', 'Five names, one account. Different flats, but the land shares add up to one block.'],
      ['cengiz', 'You can have five uncles. Nobody makes you have five accounts.'],
      ['defne', 'Please say something like that when the lawyers are listening.'],
      ['cengiz', 'What are you going to do when you find a building that really isn\'t worth saving?'],
      ['defne', 'The same thing I was going to do yesterday. Ask how you know.'],
    ]);

    m.objective('File the registration beside the parcel number.');
    m.help('Press Interact to save the registration in Defne’s case notes.');
    await m.until(() => G.input.hit('interact'));
    await m.talk([
      ['defne', 'At least now I know which addresses to ask about.'],
    ]);
  },
};
