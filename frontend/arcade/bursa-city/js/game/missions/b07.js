import { G } from '../../core/g.js';

export default {
  id: 'b07',
  title: 'The Door After This One',
  char: 'kerem',
  chapter: 3,
  after: ['k12'],
  start: 'teahouse',
  giver: 'nermin',
  reward: 0,
  date: '2026-10-24',
  hour: 9,
  weather: 'fair',
  brief: 'Hear the verified findings and live out the plan the quarter has actually earned.',

  async run(m) {
    if (!m.from) {
      await m.talk([
        ['nermin', 'Before we start: people in the back deserve to hear it once without you arguing over it.'],
        ['defne', 'The certified lab results weren\'t the ones filed. The replacement pages carry false signatures.'],
        ['selma', 'The laboratory\'s sworn return is in the record. The surviving originals stay with my desk.'],
        ['cengiz', 'Let them hear the other part before I tell you anything about what I knew.'],
        ['defne', 'Some of the damage is real. That is a separate finding, not an endorsement of the offers.'],
        ['munevver', 'What happens to people after the word \'finding\'?'],
      ]);

      const flags = G.state.flags;
      if (flags.sample_record) {
        await m.talk([
          ['defne', 'The unretouched picture fixes the crate at the original test. It makes the substitution harder to deny.'],
        ]);
      }
      if (flags.archive_copy) {
        await m.talk([
          ['selma', 'The stamped duplicate is why they can\'t blame this on a loose photocopy.'],
        ]);
      }
      if (flags.named_witness) {
        await m.talk([
          ['selma', 'We can use the witness statement to connect the handoff to its payment. His address stays off the record.'],
        ]);
      }
      if (flags.zafer_receipts) {
        await m.talk([
          ['zafer', 'My receipts are on the record. I\'d have preferred a nicer record. It wouldn\'t have been mine.'],
        ]);
      }
      if (!flags.sample_record && !flags.archive_copy && !flags.named_witness && !flags.zafer_receipts) {
        await m.talk([
          ['selma', 'The certified comparison proves the forgery. The public finding won\'t name a payer we can\'t establish.'],
        ]);
      }

      m.objective('Post the verified finding before the owners’ share vote.');
      m.help('Press Interact to post the public finding without the protected attachments.');
      await m.until(() => G.input.hit('interact'));
      await m.talk([
        ['cengiz', 'I believed the worst job should go first. I also made an offer on a flat I thought was cheap.'],
        ['defne', 'You don\'t get to say one of those things cancels the other.'],
        ['cengiz', 'I wasn\'t going to. I wanted to say it without a microphone. Everybody told me I should use the microphone.'],
        ['baris', 'Somebody wrote my mother\'s address on her receipt. If you don\'t need it, leave her out of this.'],
        ['selma', 'It\'s not in the public copy. Read the report and then read the charges when they\'re filed.'],
        ['kerem', 'We\'ll see the hearing notice through before we take anybody a key.'],
      ]);
      m.checkpoint('hearing_closed');
    } else m.ped('nermin', 'teahouse');

    const flags = G.state.flags;
    const commitments = [
      'held_offer',
      'tenant_list',
      'written_terms',
      'independent_test',
      'relocation_fund',
    ].filter((key) => flags[key]).length;
    const renewalShares = commitments >= 3 ? 7 : 6;
    const renewal = renewalShares > 12 / 2;
    if (renewal) {
      await m.talk([
        ['nermin', 'Seven of twelve shares signed the amended plan. The owners chose to renew together, not sell up.'],
        ['defne', 'That\'s the plan, not permission to put anybody out. The dissenting owners still have to be served.'],
        ['defne', 'Independent checks, rent and return guarantees, open accounts. No key until the next key is ready.'],
        ['cengiz', 'I backed your terms. I can do the work under that contract, but the cheap options go.'],
        ['munevver', 'I can\'t afford to grow old in two places. Tell me which one has the chair waiting.'],
      ]);

      if (!flags.relocation_fund) {
        await m.talk([
          ['defne', 'The repair reserve stays put. The buyback premiums will fund the return guarantee instead.'],
          ['cengiz', 'That was the money I thought I was going to keep. Put it on the books so I can see it go.'],
        ]);
      }
      m.objective('Renew the quarter: register the guarantees and help Münevver move for the first work phase.');
      await m.goto('bank', {
        vehicle: false,
        text: 'Witness the binding relocation guarantee at the counter.',
      });
      m.help('Press Interact to sign for the public copy of the guarantee.');
      await m.until(() => G.input.hit('interact'));
      await m.goto('kerem_home', {
        vehicle: false,
        text: 'Meet Münevver before handing over her old key.',
      });
      await m.carry(2, 'kerem_home', m.near('kerem_home', 6, 2), 'Carry two crates down to the relocation van.');
      const van = m.car('dobla', m.road('kerem_home', 'park'), {
        color: '#e0d9c6',
      });
      const gran = m.ped('munevver', 'kerem_home', {
        clip: 'idle_fold',
      });
      await m.enter(van);
      await gran.enter(van, 1);
      m.protect(van, 'The first relocation van was lost before it reached the temporary flat.');
      m.protect(gran, 'Münevver did not reach the temporary flat safely.');
      const move = m.timer(170, 'The relocation desk shut before Münevver could collect her temporary key.');
      await m.goto(m.road('park'), {
        r: 9,
        vehicle: van,
        text: 'Drive Münevver to the temporary flat by the park.',
      });
      m.help('Come to a complete stop.');
      await m.until(() => Math.abs(van.speed) < 0.55);
      move.stop();
      gran.leave();
      await m.goto('park', {
        vehicle: false,
        text: 'Take Münevver to collect the temporary key.',
      });
      m.help('Press Interact to hand Münevver both the key and her return agreement.');
      await m.until(() => G.input.hit('interact'));
      await m.talk([
        ['munevver', 'That window doesn\'t face my window.'],
        ['kerem', 'No. They wrote \'temporary\' on every page except the one with the view.'],
        ['munevver', 'Put the biscuit tin where I can see it. It can start practising being at home.'],
      ]);
    } else {
      await m.talk([
        ['nermin', 'Six of twelve shares backed rebuilding. Half is not a majority.'],
        ['defne', 'The forged report can\'t justify demolition. The blocks stand for now, but the emergency work goes ahead.'],
        ['nermin', 'And the corrected survey stays public, not because it\'s pleasant to look at.'],
        ['cengiz', 'Some flats still have to empty for shoring. Don\'t sell them \'keep\' if you mean \'nothing changes\'.'],
        ['munevver', 'The owners pay the first repair levy. Then somebody still has to go up and ask them for it.'],
      ]);

      if (flags.relocation_fund) {
        await m.talk([
          ['defne', 'Keep the relocation account for the people displaced by repairs. Return still means return.'],
          ['nermin', 'Put their keys in the top drawer. We will open it with them, not for them.'],
        ]);
      }
      m.objective('Preserve the blocks: lodge the repair notices and clear the first repair bay.');
      await m.goto('police', {
        vehicle: false,
        text: 'Lodge the finding with the independent repair notice attached.',
      });
      m.help('Press Interact to obtain the public case receipt.');
      await m.until(() => G.input.hit('interact'));
      await m.goto('site_a', {
        vehicle: false,
        text: 'Collect the approved temporary screening for the repair bay.',
      });
      const screenVan = m.car('dobla', m.road('site_a', 'kerem_home'), {
        color: '#e0d9c6',
      });
      const bay = m.timer(300, 'The repair crew left before the cleared bay and its notice were ready.');
      await m.carry(2, 'site_a', m.near('site_a', 6, 4), 'Load the protective screens into the van.');
      await m.enter(screenVan);
      await m.goto(m.road('kerem_home'), {
        r: 10,
        vehicle: screenVan,
        text: 'Bring the protective screens back to the block.',
      });
      await m.goto(m.near('kerem_home', 6, 2), {
        vehicle: false,
        text: 'Confirm the temporary closure line at the block.',
      });
      m.help('Press Interact to mark the bay ready for the qualified crew.');
      await m.until(() => G.input.hit('interact'));
      bay.stop();
      await m.talk([
        ['nermin', 'We\'re boarding the bay, not the whole block. I need the room at the back free for people displaced.'],
        ['kerem', 'I\'ll give up mine. Does it look like it\'s big enough?'],
        ['munevver', 'It will when you take your things out of it. We can start there.'],
      ]);
    }

    m.flag('ending', renewal ? 'renew' : 'preserve');
    m.flag('forgery_exposed', true);
    await m.talk([
      ['defne', 'They\'ll ask when this is over.'],
      ['kerem', 'Tell them when the kettle\'s on. It\'s a time we can actually keep.'],
    ]);
  },
};
