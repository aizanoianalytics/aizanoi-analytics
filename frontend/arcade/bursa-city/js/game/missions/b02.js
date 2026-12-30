import { G } from '../../core/g.js';

export default {
  id: 'b02',
  title: 'A Quorum in Slippers',
  char: 'defne',
  chapter: 2,
  after: ['b01'],
  start: 'kerem_home',
  giver: 'nermin',
  reward: 3250,
  date: '2025-01-12',
  hour: 14,
  weather: 'overcast',
  brief: 'Get seven of twelve equal land shares behind a mandate to negotiate, not a decision to rebuild.',

  async run(m) {
    if (!m.from) {
      await m.talk([
        ['nermin', 'Twelve equal land shares. Seven behind us and we can go in with terms. That is all we\'re signing tonight.'],
        ['kerem', 'Gran says she won\'t sign anything until the man reads it to her.'],
        ['defne', 'I\'ll read it.'],
        ['kerem', 'She also says why do people who type a form want someone else to read it out?'],
        ['nermin', 'Because the people who type a form hope nobody ever does.'],
        ['defne', 'If the block is declared risky, owners with more than half the land shares decide how to rebuild.'],
        ['nermin', 'Seven here. Six is just a long evening.'],
        ['kerem', 'And the people who rent?'],
        ['nermin', 'No share, no vote. They still get to tell us what they need.'],
      ]);

      if (G.state.flags.held_offer) {
        await m.talk([
          ['nermin', 'I logged the first sealed offer. Six owners now know they got the same wording.'],
          ['defne', 'Start with the ones who thought they were the only ones. Don\'t show them each other\'s price.'],
        ]);
      } else {
        await m.talk([
          ['nermin', 'They used your grandmother\'s offer as a rumour. Four versions have reached me so far.'],
          ['defne', 'Then start with what the petition actually says. A rumour can\'t sign it.'],
        ]);
      }

      m.objective('Get seven equal shares behind the negotiating mandate before the register closes.');
      const vote = m.timer(180, 'The register closed before seven shares backed the negotiating mandate.');
      const stairs = await m.stairs('kerem_home');
      // Floor, left or right flat, owner.
      const doors = [
        [1, 1, 'Nermin', 'nermin'],
        [2, -1, 'Tevfik', 'm_old'],
        [2, 1, 'Şule', 'f_young'],
        [3, 1, 'Fikret', 'm_adult'],
        [4, -1, 'Suna', 'f_scarf'],
        [4, 1, 'Ahmet', 'm_old2'],
        [5, 1, 'Münevver', 'munevver'],
      ];
      const owners = [];
      let on = 0;
      for (const [i, [floor, side, name, model]] of doors.entries()) {
        const owner = m.ped(model, stairs.flat(floor, side), { name, clip: 'idle' });
        owners.push(owner);
        const text = `${i}/${doors.length} shares signed. Knock at ${name}’s door, floor ${floor}.`;
        if (floor > on) await stairs.climb((on = floor), text);
        await m.goto(owner.pos, { r: 1.7, vehicle: false, marker: false, text });
        m.help('Press Interact to read the petition and collect the signature.');
        await m.until(() => G.input.hit('interact'));
        owner.play('nod', { loop: false });
      }
      vote.stop();
      await m.talk([
        ['kerem', 'The last one made me take my shoes off. I was outside.'],
        ['nermin', 'That\'s seven. Put the cap back on. We have enough to negotiate, which isn\'t the same as having a deal.'],
        ['munevver', 'You read it too quickly the second time.'],
        ['defne', 'I was hoping you\'d say that. The second page has the cost on it.'],
      ]);
      await stairs.leave();
      for (const owner of owners) owner.remove();
      m.checkpoint('eight_signatures');
    }

    await m.goto('teahouse', {
      vehicle: false,
      text: 'Bring the counterproposal to the owners’ meeting.',
    });
    await m.talk([
      ['cengiz', 'Seven shares. Would you like a photograph for the group chat, or a building?'],
      ['nermin', 'The signatures are for conditions, not demolition. Read the heading.'],
      ['cengiz', 'I can cover temporary rent for six months. I can\'t cover it forever.'],
      ['defne', 'Then write down what happens in month seven.'],
      ['kerem', 'And if somebody rents now, they\'ve still got a door to come home to.'],
      ['cengiz', 'The owners vote. I didn\'t write the law.'],
      ['munevver', 'You\'ve got a very good pen for a man who never writes anything.'],
    ]);

    const written_terms = await m.choice('What gets tabled before the meeting breaks?', [
      'Submit written rent, return and open-book terms',
      'Bank the non-binding petition and keep talks open',
    ]) === 0;
    m.flag('written_terms', written_terms);
    if (written_terms) {
      await m.talk([
        ['defne', 'Put it to the meeting as written. Temporary rent, right of return, a limit on extras.'],
        ['nermin', 'If I don\'t like what he says, I\'ll still know what he said.'],
        ['cengiz', 'That\'s not what I was expecting to sell tonight.'],
      ]);
    } else {
      await m.talk([
        ['defne', 'Minute the petition without attaching the terms. He has to come back at least once.'],
        ['nermin', 'A minute buys a minute. Put the time at the top.'],
        ['cengiz', 'Next time ask about the crane before asking about the rent. One of them costs every day.'],
      ]);
    }

    await m.talk([
      ['kerem', 'What do I tell the woman who opened the wrong door with the right pen?'],
      ['defne', 'Seven shares start a conversation tonight. A buyer with seven on the deeds could do rather more.'],
      ['nermin', 'Next time she can borrow my pen without signing for it.'],
    ]);

    m.objective('Post the result where owners who missed the meeting can read it.');
    await m.goto('kerem_home', {
      vehicle: false,
      text: 'Take the signed minute to the block noticeboard.',
    });
    m.help('Press Interact to post the minute and share it in the building group.');
    await m.until(() => G.input.hit('interact'));
    await m.talk([
      ['munevver', 'If it goes up there, don\'t put it under the dog notice. Everybody already knows that dog.'],
      ['kerem', 'They know the dog better than the signatures.'],
      ['defne', 'For now. At least it won\'t be the only thing people ask about at the door.'],
      ['nermin', 'The dog will have to learn to share the board.'],
    ]);
  },
};
