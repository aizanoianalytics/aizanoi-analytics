import { G } from '../../core/g.js';

export default {
  id: 'k10',
  title: 'One Careful Previous Owner',
  char: 'kerem',
  chapter: 3,
  after: ['d06'],
  start: 'garage',
  giver: 'zafer',
  reward: 4375,
  date: '2026-02-08',
  hour: 13,
  weather: 'overcast',
  brief: 'Test two suspicious trade-ins and find the receipts that tie the scheme to the block buyers.',

  async run(m) {
    if (!m.from) {
      await m.talk([
        ['zafer', 'I sold him a car I\'d bought off him the previous week. He said it ran better the second time.'],
        ['kerem', 'Did you fix it?'],
        ['zafer', 'I moved the seat forwards two notches. That\'s not the part that worries me.'],
        ['defne', 'The transfer says flat deposit. Both owners say they agreed to a trade-in, not a flat.'],
        ['zafer', 'A signature from me can get you a decent used car. It shouldn\'t be able to get you a fifth floor.'],
        ['kerem', 'Then show us which cars are here and which cars were only on the page.'],
      ]);

      m.objective('Compare each car’s condition with the sale sheet on a controlled test drive.');
      const tests = [
        { id: 'shaheen', color: '#a8977d', start: 'garage', finish: 'industry', plate: '16 TU 483' },
        { id: 'kestrel', color: '#888e93', start: 'industry', finish: 'scrapyard', plate: '16 RD 219' },
      ];
      for (const { id, color, start, finish, plate } of tests) {
        const car = m.car(id, m.road(start), {
          color, plate,
        });
        await m.goto(start, { r: 5, vehicle: false, text: `Inspect ${plate} before driving.` });
        m.help('Press Interact to record the plate against its sale sheet.');
        await m.until(() => G.input.hit('interact'));
        await m.enter(car);
        const test = m.timer(190, `The dealer reclaimed ${plate} before its test drive could be recorded.`);
        await m.goto(m.road(finish), { r: 8, vehicle: car, text: `Bring ${plate} to the next inspection point.` });
        m.help('Bring the car to a complete stop.');
        await m.until(() => Math.abs(car.speed) < 0.55);
        if (car.health <= 0) {
          m.fail(`The test car ${plate} was wrecked before it could be inspected.`);
        }
        test.stop();
        G.player.exit();
        car.remove();
      }
      await m.talk([
        ['kerem', 'One has burnt oil and both have new mats. The sale sheets say \'refurbished\'.'],
        ['zafer', 'I gave him the new mats so he would stop complaining about the old oil.'],
        ['defne', 'Did you authorise him to put your name against the flat deposits?'],
        ['zafer', 'I signed a line with nothing above it. There\'s your actual answer.'],
      ]);
      await m.talk([
        ['kerem', 'The listings say different owners. The front seats say one man spent a lot of time in both.'],
        ['zafer', 'The front seat\'s mine. Now can we get out of the sun before you start counting cigarette marks?'],
        ['defne', 'I want to know who got the transfer, not how comfortable he was getting it.'],
        ['zafer', 'The person who was most comfortable never came to pick up either car.'],
      ]);

      m.checkpoint('two_test_drives');
    }

    await m.goto('garage', {
      vehicle: false,
      text: 'Spread the signed receipts out on Zafer’s workbench.',
    });
    await m.talk([
      ['kerem', 'Keep the ones about the van. I don\'t want to know what you paid for that van.'],
      ['zafer', 'You\'re not going to know. I haven\'t finished paying for it.'],
      ['defne', 'These are the same dates as the buyback offers. Some of this will make you look careless.'],
      ['zafer', 'There are some things I\'m privately quite careful about.'],
      ['kerem', 'Being careless with the truth is more expensive. That\'s not advice. I asked around.'],
    ]);

    const zafer_receipts = await m.choice('What goes into the case packet with Zafer’s consent?', [
      'Submit the signed receipts with his statement attached',
      'Give back his receipts; keep a comparison of independently checked records',
    ]) === 0;
    m.flag('zafer_receipts', zafer_receipts);
    if (zafer_receipts) {
      await m.talk([
        ['zafer', 'Put it down that I showed you them. I want the part I did on purpose in there as well.'],
        ['defne', 'You\'ll read it before I send it. Nothing gets put underneath the signature.'],
        ['kerem', 'Someone in the family has to be the first person to read all the way to the bottom.'],
      ]);
    } else {
      await m.talk([
        ['defne', 'The receipts stay with you. We can use the dealer\'s numbered copies and the plates.'],
        ['zafer', 'Will that make it harder to show when I first found out?'],
        ['defne', 'Yes. I\'m not going to be kind by telling you it won\'t.'],
      ]);
    }

    await m.goto(m.near('garage', 3, 2), {
      r: 1.7,
      vehicle: false,
      text: 'Compare the numbers against the independently dated register.',
    });
    m.help('Press Interact to initial the comparison without signing a sales form.');
    await m.until(() => G.input.hit('interact'));

    m.objective('Return the garage register and drop the comparison with Defne.');
    m.help('Press Interact to give Zafer back his garage register.');
    await m.until(() => G.input.hit('interact'));
    await m.goto('defne_office', {
      vehicle: false,
      text: 'Take the comparison sheet to Defne.',
    });
    m.help('Press Interact to put the comparison in the evidence folder.');
    await m.until(() => G.input.hit('interact'));
    await m.talk([
      ['defne', 'Same buying account on both transfers. The cars went to different people.'],
      ['kerem', 'They didn\'t go very far at all, if you ask the engines.'],
      ['zafer', 'There\'s one of mine left to pay. Well, there are three. I was practising how one would sound.'],
      ['kerem', 'It sounded expensive in a different way.'],
    ]);
  },
};
