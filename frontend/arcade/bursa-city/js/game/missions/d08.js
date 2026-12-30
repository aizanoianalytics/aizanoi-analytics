import { G } from '../../core/g.js';

export default {
  id: 'd08',
  title: 'Same Sample, Different City',
  char: 'defne',
  chapter: 3,
  after: ['b05'],
  start: 'station_ata',
  giver: 'selma',
  reward: 4750,
  date: '2026-06-24',
  hour: 8,
  weather: 'fair',
  brief: 'Cross-check an east-line lab certificate against the samples, dates and signatures in the local copy.',

  async run(m) {
    if (!m.from) {
      await m.talk([
        ['selma', 'The courier rang from Kestel. His notes say to get out at Arabayatağı.'],
        ['defne', 'Those are old notes. Stay on the M2 towards Uludağ Üniversitesi and get off at Ataevler.'],
        ['volkan', 'He sent a screenshot of the map. The phone was on 5G. The map was not.'],
        ['defne', 'Tell him to keep the fare receipt. One trip, even if his map says two.'],
        ['selma', 'I\'m going to ignore your travel claim until one of these sheets has a different number on it.'],
      ]);

      m.objective('Pick up the certified lab copy from the Kestel courier.');
      const train = m.timer(155, 'The lab courier left the Ataevler appointment with the certified copy still sealed.');
      await m.goto('station_ata', {
        vehicle: false,
        text: 'Wait at the Ataevler station entrance, not on the platform.',
      });
      m.help('Press Interact to log the courier’s seal before collecting the certificate.');
      await m.until(() => G.input.hit('interact'));
      train.stop();
      await m.talk([
        ['defne', 'This is a district lab copy. Their technician didn\'t sign the report we were sold.'],
        ['selma', 'That says the names aren\'t the same. It doesn\'t say whose signature got used.'],
        ['volkan', 'I can see why you have to buy a lot of tea to be a detective.'],
        ['selma', 'Try not to make it sound like the interesting part.'],
      ]);

      if (G.state.flags.sample_record) {
        await m.talk([
          ['defne', 'My first picture has both labels in frame. No crop; you can see the edge of the older one.'],
          ['selma', 'Good. Put the picture beside the certificate, not on top of it.'],
        ]);
      } else {
        await m.talk([
          ['defne', 'The picture in the file is the office copy. It won\'t do the work I want it to do.'],
          ['selma', 'Then make the record carry it. At least you wrote down that there was a problem.'],
        ]);
      }

      await m.goto('phoneshop', {
        vehicle: false,
        text: 'Use Volkan’s scanner to make a working set.',
      });
      m.help('Press Interact to scan the certificate and seal without altering the original.');
      await m.until(() => G.input.hit('interact'));
      await m.talk([
        ['volkan', 'One copy for the office and one for you. I didn\'t adjust the contrast.'],
        ['defne', 'Good. I want the ugly grey bit where one date doesn\'t agree with the other.'],
        ['selma', 'Attach the envelope reference. I\'ve met people who could argue with a date for six weeks.'],
        ['volkan', 'Anybody who wants a seventh week has to pay me for the paper.'],
      ]);

      m.checkpoint('certificate_received');
    }

    await m.goto('defne_office', {
      vehicle: false,
      text: 'Spread the three comparison sheets across Defne’s desk.',
    });
    m.objective('Match the lab’s original number, building and signing date to the local duplicate.');
    const scan = m.timer(165, 'The intake desk closed before Defne finished comparing the signed entries.');
    const comparison = [
      { dx: 3, dz: 2, text: 'Compare the lab sample’s original serial number.' },
      { dx: -3, dz: 2, text: 'Compare which block the independent lab actually tested.' },
      { dx: 0, dz: 5, text: 'Compare the signature with the lab’s certified list.' },
    ];
    for (const { dx, dz, text } of comparison) {
      await m.goto(m.near('defne_office', dx, dz), {
        r: 1.3,
        vehicle: false, text,
      });
      m.help('Press Interact to record the mismatch in the working set.');
      await m.until(() => G.input.hit('interact'));
    }
    scan.stop();
    await m.talk([
      ['defne', 'Same serial number. Different block. Different date. Same name, but not his signature.'],
      ['selma', 'The certified source establishes that much. Now we can call the filed reports forged.'],
      ['defne', 'The ground movement is still real.'],
      ['selma', 'Yes. A forgery isn\'t a structural repair.'],
      ['volkan', 'I\'m writing that on the photocopier. In very small letters, so no one gets the wrong idea.'],
    ]);

    await m.goto(m.near('defne_office', 4, 1), {
      r: 1.5,
      vehicle: false,
      text: 'Record the certified laboratory source before leaving the desk.',
    });
    m.help('Press Interact to record the source separately from the photocopies.');
    await m.until(() => G.input.hit('interact'));

    await m.goto('police', {
      vehicle: false,
      text: 'Lodge the original and the comparison as separate items.',
    });
    m.help('Press Interact to get receipts for both items.');
    await m.until(() => G.input.hit('interact'));
    await m.talk([
      ['selma', 'Keep your receipt even if you think I\'m going to remember your face.'],
      ['defne', 'I wouldn\'t dream of asking a face to do a document\'s job.'],
      ['volkan', 'That\'s exactly what you said on your first day doing viewings.'],
      ['defne', 'I should have put it in the handbook before I lost my handbook privileges.'],
    ]);
  },
};
