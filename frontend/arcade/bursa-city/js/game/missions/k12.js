import { G } from '../../core/g.js';

export default {
  id: 'k12',
  title: 'A Last Round of Keys',
  char: 'kerem',
  chapter: 3,
  after: ['b06'],
  start: 'teahouse',
  giver: 'rifat',
  reward: 3875,
  date: '2026-10-03',
  hour: 17,
  weather: 'fair',
  brief: 'Reconcile the key log and give owners and tenants notice of the hearing later this month.',

  async run(m) {
    if (!m.from) {
      await m.talk([
        ['rifat', 'The tags are still there. You did leave them alone. I wrote that in the book and dated it.'],
        ['kerem', 'Did you write that I lost the game?'],
        ['rifat', 'Anyone who reads the book will infer it.'],
        ['defne', 'Get the key holders to initial the returns. There are people who think a key is all we need to move them.'],
        ['kerem', 'What do we need as well?'],
        ['defne', 'Their permission. Their address. And a plan for when none of the other plans is convenient.'],
      ]);

      m.objective('Reconcile the old claim tags and return keys to their owners.');
      const van = m.car('dobla', m.road('teahouse', 'covered_market'), {
        color: '#cfcbc2',
      });
      const rounds = [
        ['teahouse', 'Check the tag references against Rıfat’s dated log.'],
        ['covered_market', 'Meet the spare-key holder outside the new covered market.'],
        ['kerem_home', 'Return the fifth-floor copy and get the receipt initialled.'],
      ];
      const log = m.timer(250, 'The return desk closed with keys still signed out under the wrong names.');
      for (const [i, [place, text]] of rounds.entries()) {
        if (i === 1) await m.enter(van);
        await m.goto(place, {
          r: 4,
          vehicle: false, text,
        });
        m.help('Press Interact to compare and receipt the key entry.');
        await m.until(() => G.input.hit('interact'));
      }
      log.stop();
      await m.talk([
        ['munevver', 'Your grandfather gave me two keys. He said the third was in a safe place.'],
        ['kerem', 'Where was it?'],
        ['munevver', 'In his coat. Three years we had a safe place nobody could wash.'],
        ['defne', 'Keep yours. Nobody here has agreed to give up a door yet.'],
      ]);

      if (G.state.flags.early_shuttle) {
        await m.talk([
          ['nermin', 'Dawn rota is on the board. An early key handoff won\'t strand the appointment people.'],
        ]);
      } else {
        await m.talk([
          ['nermin', 'The rota starts after nights. Before that you\'re the one taking somebody if it comes up.'],
          ['kerem', 'Put my number under yours. Nobody needs three committees to wake up early.'],
        ]);
      }
      await m.talk([
        ['kerem', 'That\'s three keys back on the right rings. I didn\'t know that could feel like giving somebody back a room.'],
        ['defne', 'It doesn\'t give the room back. It gives them the chance to decide what happens inside it.'],
        ['rifat', 'I\'ve watched men come in here to sell a car and find their own car in the yard. Same look.'],
        ['munevver', 'If you want a room to yourself, take your things off my chair first.'],
      ]);

      m.checkpoint('keys_returned');
    }

    await m.goto('kerem_home', {
      vehicle: false,
      text: 'Collect the meeting notices and the delivery register.',
    });
    await m.talk([
      ['defne', 'Meeting notice, not an order to move. Owners get the vote. Tenants get to hear what affects them.'],
      ['kerem', 'This is going to take all evening.'],
      ['munevver', 'It took all afternoon when you delivered jars. You had nothing pleasant to say about it then either.'],
      ['kerem', 'I said you were surprisingly happy with the jars. I apologise for the surprise.'],
      ['nermin', 'Meet him at Beşevler. The train takes fifty off his BursaKart before he gets any of it back.'],
    ]);

    await m.goto(m.near('kerem_home', -4, 3), {
      r: 2,
      vehicle: false,
      text: 'Check the names against the signed distribution sheet.',
    });
    m.help('Press Interact to post the public meeting notice and sort the courtesy copies.');
    await m.until(() => G.input.hit('interact'));

    m.objective('Deliver the courtesy copies in person before the desk shuts.');
    const serveVan = m.car('dobla', m.road('kerem_home', 'station_bes'), {
      color: '#cfcbc2',
    });
    await m.enter(serveVan);
    const serve = m.timer(950, 'The desk shut before the last resident received a copy of the meeting notice.');
    for (const [place, text] of [
      ['station_bes', 'Meet the owner coming home by BursaRay.'],
      ['park', 'Deliver the tenant’s copy at the park meeting point.'],
      ['teahouse', 'Hand the reserve copy to the evening shift representative.'],
    ]) {
      await m.goto(place, {
        r: 4,
        vehicle: false, text,
      });
      m.help('Press Interact to deliver the copy and record its receipt.');
      await m.until(() => G.input.hit('interact'));
    }
    serve.stop();
    await m.talk([
      ['nermin', 'Leave the notice up at least fifteen days. Nobody needs to bring a copy to earn a chair.'],
      ['defne', 'We count land shares for the vote. The chairs are for anyone who lives there.'],
      ['kerem', 'If I\'ve still got the spare chairs in my van, can somebody tick my name twice?'],
    ]);

    m.help('Press Interact to close the notice register with Rıfat.');
    await m.until(() => G.input.hit('interact'));
    await m.talk([
      ['rifat', 'The one thing about giving people a signed receipt is they might expect to see you again.'],
      ['kerem', 'I know. That\'s the one part I used to leave out.'],
      ['defne', 'At the hearing we read the findings before we talk about anybody\'s offer.'],
      ['defne', 'If the plan passes, owners who didn\'t sign get a separate offer. Fifteen days from service.'],
      ['rifat', 'Come and have the last glass before you learn to say no without a drink in your hand.'],
      ['kerem', 'I can say no without it. I would just rather not tonight.'],
    ]);
  },
};
