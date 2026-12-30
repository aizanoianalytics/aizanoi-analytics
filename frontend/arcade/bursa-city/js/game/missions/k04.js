import { G } from '../../core/g.js';

export default {
  id: 'k04',
  title: 'A Very Small Piece of Luck',
  char: 'kerem',
  chapter: 1,
  after: ['k03'],
  start: 'teahouse',
  giver: 'rifat',
  reward: 3250,
  date: '2024-08-03',
  hour: 18,
  weather: 'fair',
  brief: 'Play tavla with Rıfat to learn who leaves a spare set of keys at his table.',

  async run(m) {
    if (!m.from) {
      await m.talk([
        ['rifat', 'You want information. I want someone to lose a game without telling me about probability.'],
        ['kerem', 'I can lose quietly. Ask anybody.'],
        ['rifat', 'Zafer loses loudly on your behalf. Sit at the end that doesn\'t wobble.'],
        ['kerem', 'Whose tea is that?'],
        ['rifat', 'A man\'s. He pays and leaves it untouched. At my age I count that as good service.'],
        ['kerem', 'Does he leave anything else?'],
        ['rifat', 'He puts the chair back exactly where it was. You\'ll see why I remember him.'],
      ]);

      const host = m.ped('rifat', 'teahouse', {
        clip: 'tavla',
      });
      await m.goto(m.near('teahouse', 1, 1), {
        vehicle: false,
        text: 'Take the free seat at Rıfat’s board.',
      });
      m.objective('Play the first game of tavla.');
      const first = await m.minigame('tavla', {
        stake: 0,
        difficulty: 1,
        opponent: 'Rıfat',
      });
      host.play('tea', { loop: true });
      if (first.won) {
        await m.talk([
          ['rifat', 'Who taught you to count the outside points?'],
          ['kerem', 'Gran. She didn\'t let me win until I could count the outside points.'],
          ['rifat', 'Then she taught two things and you were only expecting one.'],
        ]);
      } else {
        await m.talk([
          ['rifat', 'Don\'t lift it. I want to enjoy the position all the pieces died in.'],
          ['kerem', 'I was trying to give you something to do.'],
          ['rifat', 'You gave me something to tell Zafer.'],
        ]);
      }

      await m.goto('grocer', {
        vehicle: false,
        text: 'Find Rıfat’s clean glasses at the grocer’s.',
      });
      await m.carry(1, 'grocer', 'teahouse', 'Bring the crate of glasses to the counter.');
      await m.talk([
        ['kerem', 'Does he drink out of glass or out of other people\'s trouble?'],
        ['rifat', 'I don\'t know what he drinks out of. I know what table he leaves it on.'],
        ['kerem', 'Can I use the table?'],
        ['rifat', 'Pay for what you spill.'],
      ]);
      m.checkpoint('the_second_glass');
    } else {
      m.ped('rifat', 'teahouse', { clip: 'tea' });
    }

    await m.talk([
      ['rifat', 'I\'ll put out the second glass. You can sit there until I lift the tray.'],
      ['kerem', 'What if he doesn\'t come?'],
      ['rifat', 'There\'ll be no loss. You\'ll have to drink both glasses.'],
      ['volkan', 'Is there room at the grown-ups\' table?'],
      ['rifat', 'There will be when you pay for last Thursday.'],
      ['volkan', 'Last Thursday is why I need to sit down.'],
    ]);

    m.objective('Play a second game while the other table turns over.');
    const match = await m.minigame('tavla', {
      stake: 0,
      difficulty: 2,
      opponent: 'Rıfat',
    });
    if (match.won) {
      await m.talk([
        ['rifat', 'Good. I can tell you without making it look like a payment.'],
        ['kerem', 'Is your dignity all right?'],
        ['rifat', 'Ask me tomorrow. It has to walk home first.'],
      ]);
    } else {
      await m.talk([
        ['rifat', 'You\'ll settle for carrying a tray. Nobody ever lost a tea tray to a pair of sixes.'],
      ]);
      const tray = m.timer(75, 'The quiet table was cleared before Kerem brought the last tray round.');
      await m.carry(1, 'teahouse', m.near('teahouse', 3, 3), 'Carry the tray to the quiet table.');
      tray.stop();
      await m.talk([
        ['kerem', 'Shall I put the dice in the sink as well?'],
        ['rifat', 'The dice are grateful they can go home with me and not you.'],
      ]);
    }

    await m.goto(m.near('teahouse', 5, -2), {
      vehicle: false,
      text: 'Go round to the quiet side of the teahouse.',
    });
    m.help('Press Interact to read the archive number on the claim tag.');
    await m.until(() => G.input.hit('interact'));
    await m.talk([
      ['rifat', 'He collects keys for people he says are abroad. Some of them were here on Tuesday.'],
      ['kerem', 'Can I take a photo of the tag?'],
      ['rifat', 'Write down the archive number. I don\'t want the keys turning up in somebody\'s group.'],
      ['kerem', 'You waited two games to give me one number.'],
      ['rifat', 'I gave you the number after I saw whether you pick things up that aren\'t yours.'],
      ['volkan', 'Did you find out?'],
      ['rifat', 'He plays badly when he\'s worried. That\'s useful too.'],
    ]);

    await m.goto('defne_office', {
      vehicle: false,
      text: 'Meet Defne outside her office with the number, not the keys.',
    });
    m.help('Press Interact to compare the tag number with the public register.');
    await m.until(() => G.input.hit('interact'));
    await m.talk([
      ['defne', 'These are release numbers. If he bought the flats, he wouldn\'t be signing the keys out again.'],
      ['kerem', 'Rıfat said to go back for a rematch if we find anything.'],
      ['defne', 'Then we\'d better find something you can lose honestly.'],
    ]);
  },
};
