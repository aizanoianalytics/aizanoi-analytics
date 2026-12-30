import { G } from '../../core/g.js';

export default {
  id: 'k09',
  title: 'Room for the Invoice',
  char: 'kerem',
  chapter: 2,
  after: ['b04'],
  start: 'warehouse',
  giver: null,
  reward: 5000,
  date: '2025-10-07',
  hour: 20,
  weather: 'overcast',
  brief: 'Get Erol’s invoice box out of the warehouse without letting its watchers destroy it.',

  async run(m) {
    if (!m.from) {
      await m.talk([
        ['kerem', 'Erol left a voice note. Ask for the invoice box, not the cash box.'],
        ['defne', 'Correct. If he offers you a cash box, tell him he has overestimated us.'],
        ['baris', 'Give the book back to Erol. The blokes inside aren\'t readers.'],
        ['kerem', 'Did you bring them?'],
        ['baris', 'I told them they\'d get paid for locking up. I didn\'t say I\'d be here to watch it.'],
        ['defne', 'What will you do if they don\'t just lock up?'],
        ['baris', 'I don\'t know yet. I can try looking disappointed.'],
      ]);

      await m.goto(m.near('warehouse', 3, -3), {
        vehicle: false,
        text: 'Reach the loading door on foot.',
      });
      const watchers = [
        m.ped('m_guard', m.near('warehouse', 6, 0), {
          name: 'Front watcher',
          clip: 'idle_fold',
        }),
        m.ped('m_worker', m.near('warehouse', 1, -9), {
          name: 'Yard watchman',
          clip: 'idle_fold',
        }),
      ];
      for (const w of watchers) w.health = 38;
      m.objective('Defend yourself when the watchers block the door. No weapons needed.');
      m.help(`${m.key('attack')}: punch. ${m.key('block')}: block.`);
      const clock = m.timer(120, 'The invoice box was taken out the back while Kerem was held at the door.');
      await m.fight(watchers, {});
      clock.stop();
      await m.talk([
        ['kerem', 'You can leave. I need paper. I don\'t need you to be sorry.'],
        ['baris', 'You\'ve got a funny way of making me think about the money I earn.'],
        ['kerem', 'I can try looking disappointed.'],
        ['baris', 'You haven\'t changed that much, then.'],
      ]);

      await m.goto(m.near('warehouse', 9, 2), {
        vehicle: false,
        text: 'Reach the marked loading desk.',
      });
      m.help('Press Interact to find the invoice box Erol described.');
      await m.until(() => G.input.hit('interact'));
      await m.talk([
        ['defne', 'Don\'t call the top page a confession. Call it an invoice until we\'ve got something else.'],
        ['kerem', 'The printout underneath has the same invoice number and twice the quantity.'],
        ['defne', 'All right. Call the one underneath a problem.'],
      ]);
      await m.talk([
        ['baris', 'Erol kept that collection because he wanted to prove somebody owed him.'],
        ['defne', 'That doesn\'t disqualify him. Most witnesses aren\'t in it for the filing.'],
        ['kerem', 'Should I bring the whole thing?'],
        ['defne', 'Yes. Don\'t make the decision about what matters standing next to a loading belt.'],
      ]);

      m.checkpoint('front_watch_clear');
    }

    await m.goto(m.near('warehouse', 9, 2), {
      vehicle: false,
      text: 'Return to the loading desk.',
    });
    await m.talk([
      ['baris', 'The other\'s at the belt. He\'s not one of mine. He\'s got wages on the paperwork.'],
      ['kerem', 'Why is he trying to make them disappear?'],
      ['baris', 'Because he isn\'t the one who decided which half of the wages were real.'],
      ['defne', 'If he leaves, let him leave. The book is what we came for.'],
    ]);

    const back = m.ped('m_adult2', m.near('warehouse', -2, -9), {
      name: 'Loading supervisor',
      clip: 'idle_fold',
    });
    back.health = 55;
    m.objective('Protect the invoice box and open a way to the collection van.');
    m.help(`${m.key('attack')}: punch. ${m.key('block')}: block.`);
    const book = m.timer(145, 'The loading office shut down before the invoice box reached the collection point.');
    await m.fight([back], {});
    await m.carry(1, m.near('warehouse', 9, 2), 'factory_gate', 'Carry the invoice box to the gate desk.');
    book.stop();
    await m.talk([
      ['kerem', 'We\'re out. Is that the whole case?'],
      ['defne', 'It\'s every weight for every load that never arrived. There won\'t be a label that says \'case\'.'],
      ['baris', 'Send the copy to Selma, not the building group. The wage slips have names on them.'],
      ['defne', 'If they\'re going in a file I\'ll tell people whose hands they\'re going into.'],
    ]);

    await m.goto('factory_gate', {
      vehicle: false,
      text: 'Keep the box in sight until Defne collects it.',
    });
    m.help('Press Interact to mark the original’s handover.');
    await m.until(() => G.input.hit('interact'));
    await m.goto('teahouse', {
      vehicle: false,
      text: 'Check Barış has got away from the yard.',
    });
    await m.talk([
      ['rifat', 'Somebody came in here with his shirt on inside out. I thought it was just pride.'],
      ['baris', 'I can afford a new one this week. Might be quicker than waiting for the water to come back.'],
      ['kerem', 'Put the right one on and go see your mum.'],
      ['baris', 'That is exactly the sort of thing you said before you went away.'],
      ['kerem', 'Before I went away there was a bit less to say it about.'],
    ]);
  },
};
