import { G } from '../../core/g.js';

export default {
  id: 'k06',
  title: 'Carry the Cold',
  char: 'kerem',
  chapter: 2,
  after: ['b02'],
  start: 'hospital',
  giver: 'zafer',
  reward: 5625,
  date: '2025-01-25',
  hour: 6.5,
  weather: 'snow',
  brief: 'Bring a stranded ambulance out of the snow and get its adult patient to hospital.',

  async run(m) {
    if (!m.from) {
      await m.talk([
        ['zafer', 'My usual driver says the main road is clear.'],
        ['kerem', 'What about the side road?'],
        ['zafer', 'His definition of clear is \'there\'s a car under the snow, so it\'s not empty\'.'],
        ['selma', 'The crew sent a pin by the old market fence. Their driver is out looking for help.'],
        ['kerem', 'Is that us?'],
        ['selma', 'It is the driver and you, if I can get the two of you in the same place.'],
      ]);

      const van = m.car('dobla', m.road('hospital', 'old_market'), {
        color: '#cfcbc2',
      });
      const driver = m.ped('m_adult', 'old_market', {
        name: 'Ambulance driver',
        clip: 'wave',
      });
      const ambulance = m.car('ambulans', m.road('old_market'), {
        color: '#eae7df',
      });
      await m.enter(van);
      m.objective('Reach the ambulance and bring its equipment from the cleared lay-by.');
      const clock = m.timer(260, 'The relief crew took over before Kerem returned with the patient’s equipment.');
      await m.goto(m.road('old_market'), {
        r: 12,
        vehicle: van,
        text: 'Drive your van to the old market site.',
      });
      await m.goto('old_market', {
        vehicle: false,
        text: 'Reach the ambulance driver beside the old market site.',
      });
      await m.talk([
        ['selma', 'Leave the trolley to the driver. Carry his spare equipment, not the patient.'],
        ['kerem', 'Is he all right to wait?'],
        ['selma', 'He\'s all right to tell me he isn\'t waiting. I\'m taking that as a good sign.'],
      ]);

      await m.carry(2, m.near('old_market', -7, 4), 'old_market', 'Bring the emergency bags to the ambulance.');
      clock.stop();
      driver.play('pick_up', { loop: false });
      await m.wait(2);
      ambulance.stop();
      await m.talk([
        ['kerem', 'Would he be warmer in my van?'],
        ['zafer', 'Your van has one heater setting. \'Eventually\'.'],
        ['selma', 'Use the ambulance. Meet the relief crew at the road sign before you take it in.'],
      ]);

      m.objective('Confirm the cleared route with the driver.');
      m.help('Press Interact to confirm the route update with the driver.');
      await m.until(() => G.input.hit('interact'));
      await m.talk([
        ['selma', 'A second ambulance has made it through to the junction. They\'re taking İhsan now.'],
        ['kerem', 'Do they still want me to move this one?'],
        ['selma', 'Leave this one. The medic needs a local driver for the turn after the square.'],
        ['zafer', 'Ask him about the pothole as well. We planted the other wheel in it.'],
      ]);

      m.checkpoint('patient_loaded');
    }

    const unit = m.car('ambulans', m.road('old_market'), {
      color: '#eae7df',
    });
    const medic = m.ped('m_adult', 'old_market', {
      name: 'Relief medic',
    });
    const passenger = m.ped('m_old2', m.near('old_market', 2, 2), {
      name: 'İhsan',
    });
    await medic.enter(unit, 1);
    await passenger.enter(unit, 2);
    await m.talk([
      ['selma', 'The relief crew swapped to a warm ambulance. The medic is riding with you.'],
      ['kerem', 'Does it have an \'eventually\' setting?'],
      ['zafer', 'It has a sticker telling you the heater was checked. That\'s better than heat.'],
      ['selma', 'He\'s not interested in your lap time. Let the wheels keep up with you.'],
    ]);

    await m.enter(unit);
    m.protect(unit, 'The replacement ambulance was wrecked with İhsan still inside.');
    m.protect(passenger, 'İhsan did not reach the hospital safely.');
    m.objective('Drive the cleared ambulance route and stop for each check-in.');
    const route = m.timer(900, 'The hospital handover window closed while the ambulance was still on the snow route.');
    for (const [place, text] of [
      ['dome_square', 'Follow the cleared lane towards the square.'],
      ['station_ata', 'Pause where the crew can check the patient.'],
      ['hospital', 'Pull in to the hospital handover point.'],
    ]) {
      await m.goto(m.road(place), {
        r: 9,
        vehicle: unit, text,
      });
      m.help('Come to a complete stop for the check-in.');
      await m.until(() => Math.abs(unit.speed) < 0.65);
      await m.wait(2);
    }
    route.stop();
    medic.leave();
    passenger.leave();
    await m.goto('hospital', {
      vehicle: false,
      text: 'Check in with the handover team at the door.',
    });
    m.help('Press Interact to confirm the patient handover.');
    await m.until(() => G.input.hit('interact'));
    await m.talk([
      ['kerem', 'Tell İhsan his bag is in the back.'],
      ['selma', 'He wants you to know he could have walked.'],
      ['kerem', 'Tell him I believed that right up until he asked for his bag.'],
      ['zafer', 'If his street doesn\'t have a cleared lane it can come and borrow mine. Apparently I own it now.'],
    ]);
  },
};
