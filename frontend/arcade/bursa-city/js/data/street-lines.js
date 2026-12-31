/** What people say to somebody in particular: how he drives, what he drives, how he runs, what he did for the quarter. */
export const STREET = {
  hello: ['Selam!', 'Kolay gelsin!', 'Merhaba, hayırlı günler.', 'Ooo, look who is walking today.', 'Selamün aleyküm, neighbour.', 'Good day to you!', 'Hoş geldin, stranger.', 'How are the mother and father?'],
  morning: ['Günaydın!', 'Günaydın! The bread is still warm, hurry.', 'Morning. Do not speak to me before my tea.', 'Early bird, eh? The metro is full already.'],
  evening: ['İyi akşamlar!', 'İyi akşamlar. Dinner calls.', 'Good evening! Have you eaten?', 'Hayırlı akşamlar, evlat.'],
  fast: ['Slow down! This is a street, not İstanbul Park!', 'My HAT! He took my hat along!', 'There are children here, you maniac!', 'Is somebody giving birth in there?!', 'I have your number plate, güzel kardeşim!', 'Yavaaaaş!', 'My slippers are over there now! Over THERE!', 'Is your tea boiling over at home?!'],
  crash: ['Did you see that?! Did you FILM that?!', 'Whoa! Straight into it!', 'Geçmiş olsun! Is everybody alive?', 'That will not polish out.', 'I am sending this to my brother-in-law right now.', 'Stand back, let me get the whole car in the picture!', 'Insurance! Call the insurance before the wife!'],
  sporty: ['Nice machine! What does it drink?', 'Is it paid for, or is it the bank’s?', 'Abi, one round? Just one? I hold on to my seat!', 'With that car you do not need manners, I see.'],
  classic: ['My father had one of these! He cried when he sold it.', 'They do not build them like that any more. Thank God.', 'That is a car with a soul. And a leak.', 'Şahin! King of the road since 1988!'],
  wreck: ['Did you wash it with stones?', 'Abi, half of your car is still on the last corner.', 'My cousin does bodywork. You need the whole family.', 'It smokes more than my uncle.'],
  police_car: ['You are no policeman. Are you? ...Officer?', 'I saw nothing. I was never here. Good day.', 'That is not your car, evladım.'],
  big: ['And where do you want to park THAT?', 'The street is three metres wide, usta. Three!', 'Do you deliver? I need gravel.'],
  bike: ['Where is your helmet? I ask as a mother.', 'Two wheels, four broken bones. My brother knows.', 'Put a jacket on, you catch cold in the kidneys!'],
  sprint: ['What did you steal?!', 'Run, run! The bus waits for nobody!', 'Is there a sale? Where is the sale?', 'My husband runs like that, from the washing-up.', 'Sit down, drink some water, you are all red!'],
  hurt: ['You are bleeding! Sit down, for God’s sake!', 'There is a clinic, you know? With doctors in it!', 'Who did that to you? ...No, do not tell me.'],
  lost: ['Are you lost? You have been standing there for a while.', 'Waiting for somebody? She is not coming, take my word.', 'You stand there like a statue. Shall I dust you?'],
  helped: ['You are the one who helps people! They talk about you at the baker’s.', 'Look, there goes the good one!', 'My aunt told me about you. She wants to know if you are married.', 'Allah razı olsun. The street needs more like you.'],
  kept: ['Hold on to your bag, Gülay. I know that face.', 'They say you find things that nobody has lost.', 'I keep my hand on my purse, no offence.'],
  rude: ['You again. Keep walking.', 'I have not forgotten your elbow, you know.', 'Ayıp! Your mother would be ashamed.', 'Careful, everybody, here comes the bulldozer.', 'Look who learned to walk on the pavement.', 'I hope your tea goes cold. Every time.'],
  kind: ['Ah, there you are! Allah razı olsun.', 'Good to see you again, güzel insan!', 'That was decent of you, back there.', 'My friend! Come by for a tea some time.', 'If all of them were like you... but they are not.'],
  dance: ['I saw you in the halay! Your left foot is not from here.', 'You dance like my father. That is not a compliment.'],
};

/** The same line to a woman: nobody calls her brother. */
export const address = (line, woman) => (woman ? line.replace(/\b([Aa])bi\b/g, '$1bla').replace(/Oğlum/g, 'Kızım').replace(/oğlum/g, 'kızım') : line);

/** Answers to what the player says with his hands (char/temper.js, game/gestures.js). */
export const GESTURE = {
  hello: ['Selam! Hoş geldin!', 'Aleyküm selam, buyur!', 'Merhaba! Do we know each other? We do now.', 'Selam selam! Come by for a tea!', 'Oh, somebody who still greets! Maşallah.'],
  joke: ['Do not wave like that, the minibus will stop.', 'Selam! I owe you nothing, do I?', 'You wave like the president. Any promises?', 'Selam! Sorry, I took you for my dentist. He never waves back.'],
  gruff: ['Hm. Selam.', 'Yes, yes. Selam. I am in a hurry.', 'What do you sell?'],
  cold: ['Keep your hello.', 'First you shove, then you greet. No.', 'I do not greet everybody. You I do not greet twice.'],
  what: ['What are you looking at?', 'Hayırdır? Is there something?', 'Do I know you? Then keep walking.'],
  thanks: ['Eyvallah!', 'Estağfurullah, for nothing!', 'Canın sağ olsun!', 'You are a gentle soul, eyvallah.'],
  peace: ['All right, all right. Let it be forgotten.', 'Well. Whoever says sorry is bigger. Eyvallah.', 'Hand on the heart, that counts. Tamam, helal olsun.'],
  why: ['What are we clapping for?', 'Bravo! ...For whom?', 'Did somebody get married?', 'Alkış! I do not know why, but alkış!'],
  halay: ['Haydaaa! Make room, I am coming!', 'I will be late for work. Hop! One round.', 'My knee! Never mind the knee, hop!', 'Who leads? Then I lead!', 'Hop, hop! At last something happens in this street!'],
  nohalay: ['In the middle of the street? In THIS economy?', 'I only dance at weddings. And only if I am paid.', 'My back has been retired since 1996.'],
  halayend: ['Ellerine sağlık! That was better than a wedding!', 'Oof, my heart. Same time tomorrow?', 'Now a tea. Who pays? You started it.', 'I have not laughed like that since the football.'],
  where: ['Where? What is it?', 'Is it a bird?', 'I see nothing. Is it gone?', 'Oh! ...No, that is a chimney.'],
  wherejoke: ['There is my wallet! Where did you find it?', 'My grandfather pointed like that. We dug for a week.', 'If that is the bus, I believe in miracles.'],
  nowhistle: ['Am I a sheepdog?', 'People sleep here in the afternoon!', 'Whistle at the stadium, not at my ear.'],
  cold_stone: ['Do not sit on the stone, you catch cold in the kidneys!', 'Get up, evladım, the ground is cold!', 'Is something wrong? Shall I bring you water?'],
  squatjoke: ['All that is missing is the sunflower seeds.', 'My uncle sat like that in 1981. We are still waiting.', 'Good place. You see everything from there, mostly shoes.'],
  fight: ['Come here, then! Come!', 'You wanted it, you get it!', 'Hold my jacket. No, hold MY jacket!'],
  back: ['What is it to YOU?', 'Go shout at your mirror!', 'Look at that. All arms and no manners.'],
  ayip: ['Ayıp, çok ayıp!', 'And you have a mother at home!', 'Shame on you. In front of the baker’s!'],
  cool: ['Ooo, somebody has not eaten yet.', 'Careful, your eyebrow falls off.', 'Again, please, I was not filming.'],
  officer: ['Easy, champion. I have a pen and a whole block of fines.', 'Those hands go into your pockets now.', 'Finished? Good. Move along.'],
  salute: ['Kolay gelsin. All quiet so far.', 'Good day, citizen. Keep it that way.'],
};
