import { G } from '../../core/g.js';

export default {
  id: 'b06',
  title: 'The Price of Coming Back',
  char: 'defne',
  chapter: 3,
  after: ['d09'],
  start: 'cengiz_office',
  giver: 'cengiz',
  reward: 0,
  date: '2026-09-14',
  hour: 13,
  weather: 'overcast',
  brief: 'Tour the work and the temporary rooms before putting a binding funding priority into the plan.',

  async run(m) {
    if (!m.from) {
      await m.talk([
        ['cengiz', 'Three estimates. One we can afford now and two we can afford after we do the first one.'],
        ['defne', 'Which one assumes people have a free place to live while the work is done?'],
        ['cengiz', 'The cheaper one.'],
        ['kerem', 'Who provides the free place?'],
        ['cengiz', 'In the cheaper one it just says \'family\'. That\'s the job title, apparently.'],
        ['nermin', 'My family is two people with two rooms. I\'ve counted them again and the number hasn\'t gone up.'],
      ]);

      if (G.state.flags.tenant_list) {
        await m.talk([
          ['nermin', 'I\'ve brought the permitted list. Names stay with me. The funded places have to match the count.'],
        ]);
      } else {
        await m.talk([
          ['nermin', 'We have a headcount from the fire and no named register. Some people still won\'t come forward.'],
        ]);
      }
      if (G.state.flags.written_terms) {
        await m.talk([
          ['defne', 'The recorded terms make this an amount, not a favour. I can put it beside the work estimate.'],
        ]);
      } else {
        await m.talk([
          ['defne', 'They minuted the discussion. No rent figure. Every figure we choose now has to be negotiated.'],
        ]);
      }

      m.objective('Verify the two estimates and the actual number of available rooms.');
      const car = m.car('cloo', m.road('cengiz_office', 'site_a'), {
        color: '#788a9a',
      });
      await m.enter(car);
      const checks = [
        ['site_a', 'Confirm what emergency work is already paid for.'],
        ['hill', 'Check which temporary rooms passed the route test.'],
        ['bank', 'Confirm who can authorise transfers from the relocation account.'],
      ];
      const figures = m.timer(1100, 'The funding desk closed before Defne verified the work and housing figures.');
      for (const [place, text] of checks) {
        await m.goto(place, {
          r: 4,
          vehicle: false, text,
        });
        m.help('Press Interact to check the amount or capacity against the sheet.');
        await m.until(() => G.input.hit('interact'));
      }
      figures.stop();
      await m.talk([
        ['kerem', 'Can we pay for both?'],
        ['defne', 'Essential works aren\'t optional. We can fund a return guarantee now or stretch the repair reserve.'],
        ['cengiz', 'Both ways start with me paying. One way I wait to get anything back.'],
        ['nermin', 'I think the man has met an owner.'],
      ]);
      m.checkpoint('numbers_checked');
    }

    await m.goto('cengiz_office', {
      vehicle: false,
      text: 'Bring the checked figures to the funding meeting.',
    });
    await m.talk([
      ['defne', 'The same money cannot be held for rent and spent on planned repairs at the same time.'],
      ['cengiz', 'If it sits in a separate account, my next site waits. So does everyone hired for it.'],
      ['kerem', 'If it doesn\'t, everybody who\'s moved has to believe they\'ll get back without a promise.'],
      ['nermin', 'A repair reserve can keep people in their flats who would otherwise move too early.'],
      ['defne', 'Yes. We should write down that both choices cost something other than his patience.'],
    ]);

    const relocation_fund = await m.choice('Where does the discretionary reserve go?', [
      'Ring-fence moves, rent and a right to return',
      'Prioritise monitored repairs and negotiate moves separately',
    ]) === 0;
    m.flag('relocation_fund', relocation_fund);
    if (relocation_fund) {
      await m.talk([
        ['defne', 'A separate account, two signatures on transfers, and a right to return at the capped charge.'],
        ['cengiz', 'They will have to say it costs them something too. Put it in plain language.'],
        ['kerem', 'They will. They have to give up a key before they get another one.'],
      ]);
    } else {
      await m.talk([
        ['defne', 'Start with the repair reserve. Publish the inspection rota beside the figures.'],
        ['nermin', 'Then we don\'t promise an apartment to anybody without a key in our hand.'],
        ['cengiz', 'Nor tell them the inspector is an apartment. I have heard that one before.'],
      ]);
    }

    await m.talk([
      ['kerem', 'Have we left enough room under the amounts for the things we don\'t know?'],
      ['defne', 'Yes. It\'s called the margin. A man tried to sell it to me as profit last week.'],
      ['cengiz', 'In other circumstances I would have asked him what it cost.'],
    ]);

    m.objective('Publish what the reserve does and what it does not buy.');
    await m.goto('kerem_home', {
      vehicle: false,
      text: 'Take the signed funding priority to the noticeboard.',
    });
    m.help('Press Interact to post the signed funding decision.');
    await m.until(() => G.input.hit('interact'));
    await m.talk([
      ['munevver', 'What does it buy me if I\'ve got arthritis?'],
      ['kerem', 'An honest description of where the stairs are.'],
      ['munevver', 'That\'s worth something. Don\'t let them take a photograph of me saying so.'],
      ['defne', 'Somebody has to be the first person who doesn\'t market the stairs.'],
    ]);
  },
};
