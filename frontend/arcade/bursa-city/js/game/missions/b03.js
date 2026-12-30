import { G } from '../../core/g.js';

export default {
  id: 'b03',
  title: 'Not Going That Way',
  char: 'kerem',
  chapter: 2,
  after: ['k07'],
  start: 'depot',
  giver: 'zafer',
  reward: 5125,
  date: '2025-03-27',
  hour: 8,
  weather: 'overcast',
  brief: 'Get the ownership file across İzmir Yolu while traffic backs up at the Acemler lane split.',

  async run(m) {
    if (!m.from) {
      await m.talk([
        ['zafer', 'I have moved two lamp posts since breakfast. They were easier company than the fare in the back.'],
        ['defne', 'It\'s open. The queue goes back to Acemler. Left lanes go through; right for Mudanya and Hürriyet.'],
        ['zafer', 'They should put that on a sign you can see from a car that isn\'t moving.'],
        ['kerem', 'What\'s on the other side?'],
        ['defne', 'The buyer claims seven of twelve shares. Our seven signed a petition. He says his are on the deeds.'],
        ['defne', 'If the block is declared risky and he really owns seven, he can decide how to rebuild it.'],
        ['kerem', 'What happens to the people who say no?'],
        ['defne', 'They get served the decision and an offer. Fifteen days from service to accept.'],
        ['defne', 'Then their shares can go to auction, first to the owners who agreed. The appraisal sets the floor.'],
        ['zafer', 'Then get the file across. I can\'t even get this bus to the other end of itself.'],
      ]);

      const queue = [
        ['citybus', 'depot'], ['lineo', 'underpass'],
        ['dobla', 'station_bes'], ['shaheen', 'station_ata'],
      ];
      for (const [id, place] of queue) {
        m.car(id, m.road(place), {
          locked: true,
        });
      }
      m.objective('Leave the jam and pass the file to the station-side runner.');
      const handoff = m.timer(500, 'The station-side runner left while the ownership file was still in the traffic queue.');
      await m.goto(m.near('depot', 5, 5), {
        vehicle: false,
        text: 'Check the inbound queue and leave the bus behind.',
      });
      await m.talk([
        ['selma', 'Stay off the boulevard. Everybody in that queue has just discovered the same side road.'],
        ['kerem', 'Can we take the underpass on foot?'],
        ['selma', 'Yes. Not the rails, not the middle of the road. Those are not an alternative.'],
      ]);

      const bike = m.car('bicycle', m.near('depot', 8, 4), {
        color: '#a3514b',
      });
      await m.enter(bike);
      await m.goto(m.road('station_ata'), {
        r: 8,
        vehicle: bike,
        text: 'Ride the side streets to the station approach.',
      });
      await m.goto('station_ata', {
        vehicle: false,
        text: 'Dismount at Ataevler and check the file.',
      });
      m.help('Press Interact to pass the file through the station-side handoff.');
      await m.until(() => G.input.hit('interact'));
      await m.goto('underpass', {
        vehicle: false,
        text: 'Follow the boulevard to the pavement by the underpass. Keep off the rails.',
      });
      handoff.stop();
      await m.talk([
        ['defne', 'Rails clear. Roads solid. Nice to see the modes of transport agreeing to specialise.'],
        ['kerem', 'I have crossed the road and become somebody who says \'modes of transport\'.'],
      ]);
      m.checkpoint('across_the_reservation');
    }

    await m.goto('underpass', {
      vehicle: false,
      text: 'Regroup on the pavement by the underpass.',
    });
    await m.talk([
      ['defne', 'On the train they tell you to keep clear of the doors.'],
      ['kerem', 'The traffic ought to have one telling it not to stand in front of itself.'],
      ['zafer', 'You know what it would do? It would stand there and ask the man in the next car what that meant.'],
      ['defne', 'The folder\'s on this side. The person who needs to accept it is not at his office.'],
      ['kerem', 'Go on. Tell me he\'s in a car.'],
      ['defne', 'He\'s on foot, using the Beşevler station entrance as a waiting room.'],
    ]);

    m.objective('Deliver the file and return with a time-stamped acknowledgement.');
    const bike2 = m.car('bicycle', m.near('underpass', -9, -2), {
      color: '#a3514b',
    });
    await m.enter(bike2);
    const meeting = m.timer(400, 'The clerk left the Beşevler waiting point without signing for the ownership file.');
    await m.goto('station_bes', {
      vehicle: false,
      text: 'Find the relocated clerk by the Beşevler stairs.',
    });
    m.help('Press Interact to get the clerk’s receipt for the file.');
    await m.until(() => G.input.hit('interact'));
    meeting.stop();
    await m.talk([
      ['defne', 'Six on the deeds. Two transferred since the petition. The seventh entry is only an option.'],
      ['defne', 'And he counted that one before it was even signed.'],
      ['kerem', 'So he\'s missing one.'],
      ['defne', 'One flat. That\'s all it takes. An offer with a signature is still not a deed.'],
      ['selma', 'Keep the receipt with the schedule. We\'ll check the originals before his count goes any further.'],
    ]);

    await m.carry(1, 'station_bes', m.near('station_bes', 4, 3), 'Carry the file box to the pedestrian exit.');
    await m.goto('depot', {
      vehicle: false,
      text: 'Bring Zafer his spare key after the handoff.',
    });
    m.help('Press Interact to hand Zafer the key and show him the signed receipt.');
    await m.until(() => G.input.hit('interact'));
    await m.talk([
      ['zafer', 'I got the bus round the roundabout.'],
      ['kerem', 'Which exit?'],
      ['zafer', 'None yet. I\'m calling it a lap.'],
      ['defne', 'Don\'t sell the receipt as evidence that the bus came.'],
      ['zafer', 'I don\'t sell very much in this traffic. I mostly supervise the diesel.'],
    ]);
  },
};
