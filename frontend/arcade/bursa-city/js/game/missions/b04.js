import { G } from '../../core/g.js';

export default {
  id: 'b04',
  title: 'The Car Behind the Bride',
  char: 'kerem',
  chapter: 2,
  after: ['d05'],
  start: 'barber',
  giver: 'zafer',
  reward: 4750,
  date: '2025-08-23',
  hour: 16.5,
  weather: 'clear',
  brief: 'Keep a wedding convoy together and deliver the bride’s uncle without turning his lift into an interrogation.',

  async run(m) {
    if (!m.from) {
      await m.talk([
        ['zafer', 'The groom has asked for less horn. The bride has asked for more arrive.'],
        ['kerem', 'Which one is paying?'],
        ['zafer', 'Her uncle. Right hand seat, no speeches from you before the photographs.'],
        ['defne', 'He\'s the one who signed for the envelope. Don\'t ask him about it in the bride\'s car.'],
        ['kerem', 'There was a time when someone said that sort of thing and I didn\'t know what it meant.'],
        ['zafer', 'There was a time when the train cost twenty-six lira. Now it\'s thirty-five. Nobody asked me.'],
        ['defne', 'Tap out within five stops and you get eight fifty back. This is why nobody lets me make a toast.'],
      ]);

      const brideCar = m.car('merzes', m.road('barber', 'dome_square'), {
        color: '#e7d9dc',
        locked: true,
      });
      m.protect(brideCar, 'The bridal car never reached the photographs.', Infinity);
      const own = m.car('lineo', m.road('clothes', 'dome_square'), {
        color: '#cfbfaa',
      });
      const uncle = m.ped('m_suit', 'clothes', {
        name: 'Erol',
        clip: 'idle_fold',
      });
      await m.goto('clothes', {
        vehicle: false,
        text: 'Collect Erol before joining the bridal car.',
      });
      await m.enter(own);
      await uncle.enter(own, 1);
      m.objective('Stay with the convoy from the shops to the park.');
      const convoy = m.timer(290, 'The wedding party went ahead without Kerem’s part of the convoy.');
      const stops = ['dome_square', 'park'];
      for (const place of stops) {
        const point = m.road(place);
        brideCar.drive({ to: point, speed: 12, style: 'calm' });
        await m.goto(point, {
          r: 9,
          vehicle: own,
          text: 'Follow the bridal car to the next photographed stop.',
        });
        // Waiting for the bride does not count against the driver.
        convoy.pause();
        m.help('Wait for the bridal car and come to a complete stop.');
        await m.until(() => brideCar.arrived || Math.hypot(brideCar.pos.x - point.x, brideCar.pos.z - point.z) < 12);
        await m.until(() => Math.abs(own.speed) < 0.7);
        await m.wait(2);
        convoy.pause(false);
      }
      if (uncle.health <= 0 || own.health <= 0) {
        m.fail('Erol’s car did not reach the wedding photographs safely.');
      }
      convoy.stop();
      uncle.leave();
      await m.goto('park', {
        vehicle: false,
        text: 'Find Erol’s place in the group photograph.',
      });
      await m.talk([
        ['kerem', 'Next to the groom, not next to every man who owns a tie.'],
        ['zafer', 'Watch that you don\'t smile like you\'re holding documents.'],
        ['defne', 'I was always told to picture something pleasant.'],
        ['kerem', 'A receipt, probably.'],
      ]);
      m.checkpoint('after_the_photos');
    }

    const returnCar = m.car('lineo', m.road('park'), {
      color: '#cfbfaa',
    });
    const uncle = m.ped('m_suit', m.near(returnCar.pos, 2, 0), {
      name: 'Erol',
    });
    await m.talk([
      ['defne', 'Erol, I\'ll send the office address. We can talk Monday, if you want.'],
      ['kerem', 'We\'re taking you home either way.'],
      ['zafer', 'It is, after all, the rare set of wheels nobody is trying to sell you.'],
      ['defne', 'Not about the wedding. About the site receipts and the consent forms.'],
      ['kerem', 'Keep the flowers away from the window or we\'ll lose one every time I turn.'],
    ]);

    await m.enter(returnCar);
    await uncle.enter(returnCar, 1);
    m.protect(returnCar, 'The return car was wrecked before Erol got home.');
    m.protect(uncle, 'Erol did not reach his drop-off after the wedding.');
    m.objective('Drive Erol home by the quieter route.');
    const evening = m.timer(170, 'Erol missed his arranged drop-off after the wedding.');
    for (const [place, text] of [
      ['mosque', 'Pause to let the front cars clear the square.'],
      ['kerem_home', 'Stop at the agreed residential drop-off.'],
    ]) {
      await m.goto(m.road(place), {
        r: 8,
        vehicle: returnCar, text,
      });
      m.help('Come to a complete stop.');
      await m.until(() => Math.abs(returnCar.speed) < 0.6);
    }
    evening.stop();
    uncle.leave();
    await m.goto('kerem_home', {
      vehicle: false,
      text: 'Walk Erol to the marked drop-off.',
    });
    m.help('Press Interact to take the warehouse slip he offers freely.');
    await m.until(() => G.input.hit('interact'));
    await m.talk([
      ['defne', 'He says he keeps the invoices at the warehouse. His name is on three that aren\'t his.'],
      ['kerem', 'So why give us one that is?'],
      ['defne', 'Because we didn\'t ask him in the photographs.'],
      ['zafer', 'You could send a card. A heart under the wedding video is not a card.'],
      ['kerem', 'It was a nice wedding. We should have done it without the envelope.'],
    ]);
  },
};
