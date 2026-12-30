import { G } from '../../core/g.js';

export default {
  id: 'd03',
  title: 'Out of Hours',
  char: 'defne',
  chapter: 1,
  after: ['k04'],
  start: 'defne_office',
  giver: null,
  reward: 0,
  date: '2024-09-08',
  hour: 21,
  weather: 'drizzle',
  brief: 'Recover an archive record before a late collection takes the originals away.',

  async run(m) {
    if (!m.from) {
      await m.talk([
        ['volkan', 'The night clerk said he can be somewhere else. He did not say we can be somewhere else.'],
        ['defne', 'He\'s right. We\'re the ones who have to decide to go in.'],
        ['volkan', 'You always look as if you belong in a corridor.'],
        ['defne', 'You always look as if you know where the loose plug is. We\'re both making do.'],
        ['kerem', 'Did Rıfat tell you the number off the key tag?'],
        ['defne', 'There\'s no entry for it in the open register. I\'ve now been told that twice.'],
        ['kerem', 'Did they tell you twice on purpose?'],
        ['defne', 'That\'s what worries me.'],
      ]);

      await m.goto(m.near('defne_office', -5, 1), {
        vehicle: false,
        text: 'Reach the archive’s staff-side entrance.',
      });
      const guard = m.ped('m_guard', m.near('defne_office', 5, 2), {
        name: 'Night attendant',
        clip: 'phone',
      });
      m.objective('Search the archive before the collection starts.');
      const access = m.timer(105, 'The archive collection began before Defne reached the right stack.');
      const tip = `Hold ${m.key('crouch')} and press ${m.key('interact')} at the entry marker.`;
      m.objective(tip);
      m.help(tip);
      await m.until(() => G.input.down('crouch') && G.input.hit('interact'));
      guard.play('idle_fold', { loop: true });
      const shelves = [[-6, 3], [-7, 6], [-3, 7]];
      for (const [dx, dz] of shelves) {
        await m.goto(m.near('defne_office', dx, dz), {
          r: 2.2,
          text: 'Find the next stack marker without drawing attention.',
        });
        const tip2 = `Hold ${m.key('crouch')} and press ${m.key('interact')} to read the marker.`;
        m.objective(tip2);
        m.help(tip2);
        await m.until(() => G.input.down('crouch') && G.input.hit('interact'));
      }
      access.stop();
      await m.talk([
        ['defne', 'This is the return ledger. Everything is ink except the names.'],
        ['volkan', 'Pencil?'],
        ['defne', 'Almost. Indents on blank paper. \'Repair\' and \'vacant\'. Same line.'],
        ['kerem', 'I delivered to that flat last week.'],
        ['defne', 'That would make it a particularly well-fed empty flat.'],
      ]);
      await m.talk([
        ['defne', 'The ledger stays here. Take down the file number, not a photo of everybody\'s details.'],
        ['kerem', 'If anyone asks, I was looking for a flat with a lift.'],
        ['volkan', 'There is a flat with a lift. There is also a sign saying the lift is broken.'],
        ['defne', 'Then tell the truth, but not at this volume.'],
      ]);

      m.checkpoint('the_outer_file');
    }

    await m.goto(m.near('defne_office', -3, 7), {
      vehicle: false,
      text: 'Find the archive collection point.',
    });
    m.objective('Compare both filing copies and leave before the collection.');
    const file = m.timer(100, 'The collection clerk came back while Defne was still in the file area.');
    const tip3 = `Hold ${m.key('crouch')} and press ${m.key('interact')} to compare the stamped pages.`;
    m.objective(tip3);
    m.help(tip3);
    await m.until(() => G.input.down('crouch') && G.input.hit('interact'));
    await m.talk([
      ['defne', 'Original and duplicate. Same flat. The copy says vacant. The older one\'s dated.'],
      ['volkan', 'My friend signed the copy. He signs what the manager slides under his phone.'],
      ['defne', 'He also signs for the tea. This doesn\'t tell me who told him to type it.'],
      ['volkan', 'If it\'s all they\'ve got, they\'ll say it was him.'],
      ['kerem', 'We don\'t make it easier for them to say it was him. We also don\'t make it disappear.'],
    ]);

    const archive_copy = await m.choice('What goes into the case folder?', [
      'Log the stamped duplicate with its chain of custody',
      'Leave it intact; log the discrepancy without the clerk’s name',
    ]) === 0;
    m.flag('archive_copy', archive_copy);
    if (archive_copy) {
      await m.talk([
        ['defne', 'The original stays. I can show what the duplicate was filed beside.'],
        ['volkan', 'Let me be the one to tell him. Before anybody with a tie does.'],
        ['kerem', 'Don\'t tell him in the teahouse. Rıfat will have a press release by breakfast.'],
      ]);
    } else {
      await m.talk([
        ['defne', 'The clerk\'s name stays here. I\'m noting where the two versions were filed.'],
        ['volkan', 'That\'s not as much use to you.'],
        ['defne', 'I know. You don\'t have to make it sound cheaper.'],
      ]);
    }

    await m.goto(m.near('defne_office', -6, 2), {
      vehicle: false,
      text: 'Leave by the staff-side marker.',
    });
    file.stop();
    await m.goto('phoneshop', {
      vehicle: false,
      text: 'Meet Kerem and Volkan away from the archive.',
    });
    m.help('Press Interact to log the discrepancy in Defne’s case notes.');
    await m.until(() => G.input.hit('interact'));
    await m.talk([
      ['kerem', 'Did you get the original?'],
      ['defne', 'I got two versions of the same fact. There\'s a larger difference than I expected.'],
      ['volkan', 'There\'s tea. I thought if we were all going to sit up we should sit up honestly.'],
      ['defne', 'Leave the archive where it is. I want to see where the next case goes.'],
      ['kerem', 'If it goes in a car, at least ask me properly.'],
    ]);
  },
};
