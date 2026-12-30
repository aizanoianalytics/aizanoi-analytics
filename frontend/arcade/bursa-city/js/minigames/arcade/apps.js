/** Civciv Arena lounge apps: modern Squad Chat, KlipTube video site, and the Retro Corner. */
import { fmtTL, loungeInfo } from './common.js';

const CONTACTS = [
  { id: 'squad', name: '#ataevler-squad', status: '4 online · voice idle', color: '#45d4a8', badge: '#' },
  { id: 'baris', name: 'Barış', status: 'at the pitch', color: '#4f9dff', badge: 'B' },
  { id: 'zafer', name: 'Zafer', status: 'in the garage', color: '#f09436', badge: 'Z' },
  { id: 'oguz', name: 'Oğuz', status: 'aura farming (claims)', color: '#a57cff', badge: 'O' },
];

function makeChats(info) {
  const tea = fmtTL(info.teaPrice);
  const simit = fmtTL(info.simitPrice);
  const rate = fmtTL(info.hourRate);
  const pitch = fmtTL(info.pitchTotal);
  const share = fmtTL(info.pitchShare);
  const pazarLine = info.hasCoveredPazar
    ? 'The new covered Ataevler pazar finally opened — indoor car park and everything. People still double-park outside it.'
    : 'They are still finishing the new covered Ataevler pazar on Yılmaz Akkılıç. Saturday is Beşevler covered market as usual.';
  const droughtLine = info.hasDrought
    ? 'Also bring your own bottle — half the street had a twelve-hour water cut yesterday and the park tap is dry.'
    : 'Also bring water; the corner kiosk started charging extra just for taking it out of the fridge.';

  return {
    squad: [
      { who: 'them', sender: 'Barış', text: `Abi, are you on Rig #07 at Civciv Arena? Your status says "in launcher" at four o'clock.` },
      { who: 'them', sender: 'Oğuz', voice: '0:07', text: 'Voice note: "Bro no cap, 240Hz makes Dust Street feel illegal, come squad up."' },
      {
        who: 'choice',
        options: [
          {
            text: `Guilty. ${rate} an hour and the teahouse hatch is still open.`,
            reply: [
              { sender: 'Barış', text: `Smart. At least they replaced the sticky mouse. Listen: we are one short for the caged pitch at seven.` },
              { sender: 'Zafer', text: `Tell him the pitch price before he says yes. ${pitch} total now — ${share} each if ten show up.` },
            ],
          },
          {
            text: 'I am doing serious neighbourhood research.',
            reply: [
              { sender: 'Zafer', text: 'You are sitting in a glowing RGB chair next to a tea kettle. I can see the blue glow from my garage.' },
              { sender: 'Barış', text: `Seven o'clock, pitch behind the park. ${pitch} for the hour, contactless tap at the gate.` },
            ],
          },
        ],
      },
      { who: 'them', sender: 'Barış', text: `Rıfat says he will play in goal, but only if nobody shoots hard and somebody buys his ${tea} çay afterwards.` },
      { who: 'them', sender: 'Oğuz', text: 'I got new turf boots off a Story ad. Authentic, the seller swore in DM. They say PRO FESYONEL on the heel.' },
      {
        who: 'choice',
        options: [
          {
            text: 'Count me in. Tell Oğuz to bring a spare pair of socks.',
            reply: [
              { sender: 'Barış', text: `Done. ${droughtLine}` },
              { sender: 'Oğuz', text: 'Watch me top-bin Rıfat. Pure aura.' },
            ],
          },
          {
            text: 'Only if I finish unblocking Tight Spot first.',
            reply: [
              { sender: 'Zafer', text: 'Every car in that puzzle is parked better than our actual street at 19:00.' },
              { sender: 'Barış', text: 'Fine, I am putting you down as "maybe", which means you arrive at 6:56.' },
            ],
          },
        ],
      },
      { who: 'them', sender: 'Barış', text: 'Also check KlipTube when you have a minute — someone uploaded a clip of Yeşilova’s 40,000 crowd and it is louder than our speakers.' },
    ],
    baris: [
      { who: 'them', sender: 'Barış', text: 'Quick one — did you see the building chat group? Forty-two unread messages before noon.' },
      {
        who: 'choice',
        options: [
          {
            text: 'Let me guess: renewal vote or shoes on the landing?',
            reply: [
              { sender: 'Barış', text: 'Both. Half the flats are worried about the earthquake inspection report, and the other half are furious about a courier leaving boxes by the lift.' },
              { sender: 'Barış', text: 'With the new rule, more than half the land shares is enough to decide — seven of twelve flats. People do the maths every evening now.' },
            ],
          },
          {
            text: 'I muted it for eight hours. Best decision this week.',
            reply: [
              { sender: 'Barış', text: 'Coward. Every single owner is counting shares now that over half the shares carries a building vote.' },
              { sender: 'Barış', text: 'Nermin abla sent a two-minute voice note and everybody replied with a thumbs-up emoji.' },
            ],
          },
        ],
      },
      { who: 'them', sender: 'Barış', text: `Grab a ${simit} simit and meet us behind the park at seven. And do not let Rıfat bring his own match ball — it weighs four kilos.` },
    ],
    zafer: [
      { who: 'them', sender: 'Zafer', text: 'Do not lie to me. I can hear the Highway Taxi music all the way from the service bay.' },
      {
        who: 'choice',
        options: [
          {
            text: 'It is driver training. I am studying İzmir Yolu merges.',
            reply: [
              { sender: 'Zafer', text: 'You are a traffic engineer now. Congratulations.' },
              { sender: 'Zafer', text: 'My record on Highway Taxi is 2,400. And I cleared Tight Spot Street 3 without using the hint button once.' },
            ],
          },
          {
            text: 'How is business at the garage?',
            reply: [
              { sender: 'Zafer', text: 'Two Shaheens needing wheel bearings and one guy in a brand-new electric SUV asking me to top up his radiator.' },
              { sender: 'Zafer', text: 'At least a Shaheen tells you what is broken by rattling in Turkish.' },
            ],
          },
        ],
      },
      { who: 'them', sender: 'Zafer', text: 'Beat 2,400 on Highway Taxi and I fix that squeak on your brake pad. Fail and I still fix it, but I put it on my Story.' },
      { who: 'them', sender: 'Zafer', text: 'Right. Back to the lift. And put ZAFER in capitals if you write my name on the board.' },
    ],
    oguz: [
      { who: 'them', sender: 'Oğuz', text: `Abi, ${pazarLine}` },
      {
        who: 'choice',
        options: [
          {
            text: 'Did Bıyık the cat move there too?',
            reply: [
              { sender: 'Oğuz', text: 'Bıyık is still supervising the bakery corner. Somebody filmed him sleeping on a simit cart for 40 minutes — it is trending on KlipTube.' },
              { sender: 'Oğuz', text: info.hasDogLaw ? 'Fewer stray dogs on the side streets since the shelter rule, so the cats think they own Ataevler now.' : 'The neighbourhood cats still act like they pay the site dues.' },
            ],
          },
          {
            text: 'What happened to the old neighbourhood forum?',
            reply: [
              { sender: 'Oğuz', text: 'Moved into fifteen chat groups and one Kare page. Civciv Arena still keeps a museum copy in the Retro Corner though.' },
              { sender: 'Oğuz', text: 'Same three uncles still argue about how many minutes it takes to walk to the metro.' },
            ],
          },
        ],
      },
      { who: 'them', sender: 'Oğuz', text: `Also my phone finally says ${info.netLabel} at the top, and my video still buffers inside the lift. Explain that.` },
    ],
  };
}

const chatSessions = {};

function freshSession() {
  return { idx: 0, log: [], queue: [], busy: false, typing: false, done: false };
}

export function buildChat(body, ctx = {}) {
  const chip = ctx.chip || null;
  const info = loungeInfo(ctx.G);
  const chats = makeChats(info);
  body.innerHTML = `
    <div class="arc-chat">
      <div class="arc-chat-side">
        <div class="arc-chat-brand">Civciv Chat</div>
        <div class="arc-chat-sub">Lounge Fibre · ${info.netLabel} Sync</div>
        <div class="arc-chat-contacts" data-contacts></div>
        <div class="arc-chat-foot">Online: 4 locals<br>Ping: 9 ms · Fibre</div>
      </div>
      <div class="arc-chat-main">
        <div class="arc-chat-head">
          <b data-name></b><span data-status></span>
          <button type="button" tabindex="-1" class="arc-mini-btn" data-act="reset">Restart chat</button>
        </div>
        <div class="arc-chat-log" data-log></div>
        <div class="arc-chat-choices" data-choices></div>
      </div>
    </div>`;
  const q = (sel) => body.querySelector(sel);
  const contactsEl = q('[data-contacts]');
  const logEl = q('[data-log]');
  const choicesEl = q('[data-choices]');
  const nameEl = q('[data-name]');
  const statusEl = q('[data-status]');
  const resetBtn = q('[data-act="reset"]');
  const timers = new Set();
  let disposed = false;
  let active = 'squad';

  for (const c of CONTACTS) {
    if (!chatSessions[c.id]) chatSessions[c.id] = freshSession();
    const b = document.createElement('button');
    b.type = 'button';
    b.tabIndex = -1;
    b.className = 'arc-chat-contact';
    b.setAttribute('data-contact', c.id);
    b.innerHTML = '<span class="arc-chat-dot"></span><span class="arc-chat-cname"></span><span class="arc-chat-cstat"></span>';
    const dot = b.querySelector('.arc-chat-dot');
    if (dot) dot.style.background = c.color;
    b.querySelector('.arc-chat-cname').textContent = c.name;
    b.querySelector('.arc-chat-cstat').textContent = c.status;
    b.addEventListener('click', () => {
      chip?.sfx('click');
      active = c.id;
      renderAll();
      pump(active);
    });
    contactsEl.appendChild(b);
  }

  function later(fn, ms) {
    const id = setTimeout(() => {
      timers.delete(id);
      if (!disposed) fn();
    }, ms);
    timers.add(id);
  }

  function renderContacts() {
    for (const b of contactsEl.children) {
      const id = b.getAttribute('data-contact');
      b.classList.toggle('is-on', id === active);
      const s = chatSessions[id];
      const last = s && s.log.length ? s.log[s.log.length - 1].text : 'No messages yet';
      b.setAttribute('title', last);
    }
  }

  function renderLog() {
    const c = CONTACTS.find((x) => x.id === active) || CONTACTS[0];
    const s = chatSessions[active];
    nameEl.textContent = c.name;
    statusEl.textContent = c.status;
    logEl.innerHTML = '';
    const start = document.createElement('div');
    start.className = 'arc-chat-note';
    start.textContent = `Logged in on Rig #07 · ${info.dateStr} · History clears when you leave the chair.`;
    logEl.appendChild(start);
    for (const m of s.log) {
      const row = document.createElement('div');
      row.className = 'arc-msg ' + (m.who === 'me' ? 'arc-msg-me' : 'arc-msg-them');
      const av = document.createElement('span');
      av.className = 'arc-msg-av';
      const sender = m.sender || c.name;
      av.textContent = m.who === 'me' ? 'Y' : sender.charAt(0).toUpperCase();
      if (m.who === 'them') av.style.background = c.color;
      const bub = document.createElement('div');
      bub.className = 'arc-msg-bubble' + (m.voice ? ' arc-msg-voice' : '');
      if (m.who === 'them' && active === 'squad') {
        const whoEl = document.createElement('div');
        whoEl.className = 'arc-msg-sender';
        whoEl.textContent = sender;
        bub.appendChild(whoEl);
      }
      if (m.voice) {
        const vTag = document.createElement('span');
        vTag.className = 'arc-voice-pill';
        vTag.textContent = `▶ ${m.voice}`;
        bub.appendChild(vTag);
      }
      const txt = document.createElement('span');
      txt.textContent = m.text;
      bub.appendChild(txt);
      row.appendChild(av);
      row.appendChild(bub);
      logEl.appendChild(row);
    }
    if (s.typing) {
      const ty = document.createElement('div');
      ty.className = 'arc-chat-typing';
      const typer = (s.queue[0] && s.queue[0].sender) || (chats[active][s.idx] && chats[active][s.idx].sender) || c.name;
      ty.textContent = `${typer} is typing...`;
      logEl.appendChild(ty);
    }
    const script = chats[active];
    const node = script[s.idx];
    choicesEl.innerHTML = '';
    if (node && node.who === 'choice' && !s.busy && !s.typing) {
      const hint = document.createElement('div');
      hint.className = 'arc-chat-pick';
      hint.textContent = 'Pick a reply:';
      choicesEl.appendChild(hint);
      for (const opt of node.options) {
        const b = document.createElement('button');
        b.type = 'button';
        b.tabIndex = -1;
        b.className = 'arc-choice';
        b.textContent = opt.text;
        b.addEventListener('click', () => {
          chip?.sfx('click');
          s.log.push({ who: 'me', text: opt.text });
          s.idx += 1;
          for (const item of opt.reply) {
            if (typeof item === 'string') s.queue.push({ text: item });
            else s.queue.push(item);
          }
          renderLog();
          pump(active);
        });
        choicesEl.appendChild(b);
      }
    } else if (s.done) {
      const done = document.createElement('div');
      done.className = 'arc-chat-pick';
      done.textContent = `${c.name} went quiet. Hit Restart chat for another round.`;
      choicesEl.appendChild(done);
    }
    logEl.scrollTop = logEl.scrollHeight;
  }

  function renderAll() {
    renderContacts();
    renderLog();
  }

  function pump(cid) {
    if (disposed) return;
    const s = chatSessions[cid];
    if (!s || s.busy || s.typing) return;
    const ui = () => {
      if (cid === active) renderLog();
      renderContacts();
    };
    if (s.queue.length) {
      s.busy = true;
      s.typing = true;
      ui();
      const item = s.queue[0];
      later(() => {
        s.queue.shift();
        s.log.push({ who: 'them', sender: item.sender, text: item.text, voice: item.voice });
        s.busy = false;
        s.typing = false;
        chip?.sfx('msg');
        ui();
        pump(cid);
      }, 420 + Math.min(820, item.text.length * 10));
      return;
    }
    const script = chats[cid];
    if (s.idx >= script.length) {
      s.done = true;
      ui();
      return;
    }
    const node = script[s.idx];
    if (node.who === 'choice') {
      ui();
      return;
    }
    s.busy = true;
    s.typing = true;
    ui();
    later(() => {
      s.log.push({ who: 'them', sender: node.sender, text: node.text, voice: node.voice });
      s.idx += 1;
      s.busy = false;
      s.typing = false;
      chip?.sfx('msg');
      ui();
      pump(cid);
    }, 420 + Math.min(820, node.text.length * 10));
  }

  resetBtn.addEventListener('click', () => {
    chip?.sfx('click');
    const old = chatSessions[active];
    if (old) {
      old.idx = 0;
      old.log = [];
      old.queue = [];
      old.busy = false;
      old.typing = false;
      old.done = false;
    }
    renderLog();
    pump(active);
  });

  renderAll();
  pump(active);

  return () => {
    disposed = true;
    for (const id of timers) clearTimeout(id);
    timers.clear();
    for (const c of CONTACTS) {
      const s = chatSessions[c.id];
      if (s) {
        s.busy = false;
        s.typing = false;
      }
      delete chatSessions[c.id];
    }
  };
}

/* ---------- KlipTube: Bursa video & short-clip platform ---------- */

function makeVideos(info) {
  const tea = fmtTL(info.teaPrice);
  const simit = fmtTL(info.simitPrice);
  return [
    {
      id: 'parking',
      cat: 'Ataevler',
      dur: '0:42',
      title: 'POV: Finding a parking bay on Yılmaz Akkılıç Cd at 19:00',
      channel: '@nilufer_dashcam',
      views: '38.4K',
      when: `3 days ago · ${info.year}`,
      likes: 2140,
      desc: 'Three courier vans, one Shaheen on hazards since Tuesday, and a guy guiding his cousin backwards with both arms.',
      comments: [
        { who: 'Zafer_Usta', text: 'Leave the Shaheen alone, it was parked there before the metro opened.' },
        { who: 'AtaevlerSakin', text: 'Literally the plot of Tight Spot on the lounge PCs.' },
        { who: 'Kurye16', text: 'Bro I was delivering a hot pide, give me ninety seconds!' },
      ],
    },
    {
      id: 'dust',
      cat: 'Gaming',
      dur: '1:18',
      title: 'Dust Street 1v4 Clutch — Civciv Arena Rig #07 (240Hz)',
      channel: '@civciv_esports',
      views: '14.9K',
      when: `1 week ago · ${info.year}`,
      likes: 1320,
      desc: 'Last round of the evening. Eagle Rifle, 14 HP left, and Rıfat yelling through the teahouse hatch that the çay is ready.',
      comments: [
        { who: 'Oguz_Pro', text: 'Cleanest flick in Nilüfer, no cap.' },
        { who: 'Baris_5v5', text: 'Now show the round before this where you bought armour and fell off the box.' },
      ],
    },
    {
      id: 'stadium',
      cat: 'Football',
      dur: '2:05',
      title: 'Yeşilova: 40,000 fans pack the ground on a lower-division night',
      channel: '@yesil_beyaz_tribun',
      views: '92.1K',
      when: `2 weeks ago · ${info.year}`,
      likes: 8740,
      desc: 'Green and white scarves from the metro stairs all the way to the floodlights. Nobody fills a stadium like Bursa.',
      comments: [
        { who: 'Bursali_16', text: 'Lower division on paper, top flight in the stands.' },
        { who: 'Rifat_Cay', text: 'I could hear the roar from Ataevler and my glass rattled.' },
      ],
    },
    {
      id: 'tea',
      cat: 'Street',
      dur: '0:54',
      title: `Simit ${simit}, Çay ${tea} — Ataevler Breakfast Tier List`,
      channel: '@bursa_sokak_tadi',
      views: '51.2K',
      when: `5 days ago · ${info.year}`,
      likes: 3890,
      desc: `Ranking every morning stop from the bakery queue to the teahouse table. Still cheaper than one chain latte on Ata Bulvarı.`,
      comments: [
        { who: 'Cayci_Baba', text: 'Thin-waisted glass or nothing. Do not put tea in a paper bucket.' },
        { who: 'Yeni_Komsu', text: 'QR menu on the table, paper menu for my uncle, everyone happy.' },
      ],
    },
    {
      id: 'taxi',
      cat: 'Gaming',
      dur: '1:04',
      title: 'Highway Taxi 3,200 pt Run — Zero Brakes on İzmir Yolu',
      channel: '@zafer_garage16',
      views: '9.6K',
      when: `3 weeks ago · ${info.year}`,
      likes: 740,
      desc: 'Recorded at Civciv Arena between two brake jobs. Every near-miss tip counted.',
      comments: [
        { who: 'Minibus_Master', text: 'Try that in real Friday traffic by the roundabout, usta.' },
        { who: 'Kerem_A', text: 'He had the sound off and still hit every checkpoint.' },
      ],
    },
    {
      id: 'cat',
      cat: 'Street',
      dur: '0:31',
      title: 'Bıyık sleeps on the simit cart for 40 minutes (completely unbothered)',
      channel: '@ataevler_kedileri',
      views: '64.7K',
      when: `Yesterday · ${info.year}`,
      likes: 6120,
      desc: 'Microchipped, well fed, zero interest in the building chat drama. Main character energy.',
      comments: [
        { who: 'Kedi_Gonullu', text: 'He walked over from the bakery for better sun.' },
        { who: 'Emekli_Usta', text: 'Most sensible resident in the whole site.' },
      ],
    },
  ];
}

function drawVideoFrame(ctx, id, t, playing) {
  const W = 320;
  const H = 180;
  ctx.clearRect(0, 0, W, H);
  if (id === 'parking') {
    ctx.fillStyle = '#1b2434';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#2d3748';
    ctx.fillRect(0, 0, W, 28);
    ctx.fillRect(0, H - 28, W, 28);
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.setLineDash([10, 10]);
    ctx.beginPath();
    ctx.moveTo(0, H / 2);
    ctx.lineTo(W, H / 2);
    ctx.stroke();
    ctx.setLineDash([]);
    // Parked row
    const cols = ['#5a739c', '#dde4ec', '#277a86', '#d96234'];
    cols.forEach((col, i) => {
      ctx.fillStyle = col;
      ctx.fillRect(24 + i * 74, 36, 54, 26);
      ctx.fillStyle = '#142030';
      ctx.fillRect(36 + i * 74, 40, 26, 18);
    });
    // Double-parked Shaheen with blinking hazards
    ctx.fillStyle = '#d8cfb8';
    ctx.fillRect(116, 76, 62, 28);
    ctx.fillStyle = '#253142';
    ctx.fillRect(130, 80, 32, 20);
    if (Math.floor(t * 3.5) % 2 === 0) {
      ctx.fillStyle = '#ffaa22';
      ctx.fillRect(114, 75, 5, 5);
      ctx.fillRect(175, 75, 5, 5);
      ctx.fillRect(114, 100, 5, 5);
      ctx.fillRect(175, 100, 5, 5);
    }
    // Circling player car
    const px = ((t * 58) % (W + 80)) - 60;
    ctx.fillStyle = '#f5b82e';
    ctx.fillRect(px, 118, 56, 26);
    ctx.fillStyle = '#1a2d44';
    ctx.fillRect(px + 12, 122, 28, 18);
    ctx.fillStyle = 'rgba(255,244,170,0.35)';
    ctx.fillRect(px + 56, 120, 28, 22);
  } else if (id === 'dust') {
    ctx.fillStyle = '#191d2b';
    ctx.fillRect(0, 0, W, 90);
    ctx.fillStyle = '#38302c';
    ctx.fillRect(0, 90, W, 90);
    // Perspective corridor walls
    ctx.fillStyle = '#c4ae7c';
    ctx.beginPath();
    ctx.moveTo(0, 14); ctx.lineTo(100, 62); ctx.lineTo(100, 118); ctx.lineTo(0, 166);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#9c865b';
    ctx.beginPath();
    ctx.moveTo(W, 14); ctx.lineTo(220, 62); ctx.lineTo(220, 118); ctx.lineTo(W, 166);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#6f5e44';
    ctx.fillRect(100, 62, 120, 56);
    // Moving bot silhouette
    const bx = 148 + Math.sin(t * 2.4) * 32;
    ctx.fillStyle = '#c84a3c';
    ctx.fillRect(bx, 78, 16, 36);
    ctx.fillStyle = '#f0d8a0';
    ctx.fillRect(bx + 4, 70, 8, 8);
    // Crosshair & occasional muzzle flash
    const flash = Math.sin(t * 9) > 0.85;
    if (flash) {
      ctx.fillStyle = '#ffe27a';
      ctx.beginPath();
      ctx.arc(160, 134, 18, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#242936';
    ctx.fillRect(146, 136, 28, 44);
    ctx.fillStyle = '#6fe8d2';
    ctx.fillRect(154, 90, 4, 1); ctx.fillRect(162, 90, 4, 1);
    ctx.fillRect(160, 84, 1, 4); ctx.fillRect(160, 92, 1, 4);
    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    ctx.fillRect(8, 8, 96, 18);
    ctx.fillStyle = '#ffd35c';
    ctx.font = 'bold 10px monospace';
    ctx.fillText('CLUTCH  1v4', 14, 20);
  } else if (id === 'stadium') {
    ctx.fillStyle = '#091122';
    ctx.fillRect(0, 0, W, H);
    // Floodlights
    for (const fx of [54, 266]) {
      const grad = ctx.createRadialGradient(fx, 24, 4, fx, 24, 92);
      grad.addColorStop(0, 'rgba(255,250,220,0.85)');
      grad.addColorStop(1, 'rgba(255,250,220,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(fx - 92, 0, 184, 116);
      ctx.fillStyle = '#fff9df';
      ctx.fillRect(fx - 12, 16, 24, 10);
    }
    // Packed green & white terraces waving
    for (let row = 0; row < 5; row++) {
      const y = 66 + row * 15;
      for (let i = 0; i < 36; i++) {
        const wave = Math.sin(t * 5 + i * 0.45 + row * 0.5) * 4;
        ctx.fillStyle = (i + row) % 2 === 0 ? '#2fa85e' : '#edf4ef';
        ctx.fillRect(6 + i * 8.6, y + wave, 7, 10);
      }
    }
    // Pitch strip below
    ctx.fillStyle = '#1f6c3d';
    ctx.fillRect(0, 144, W, 36);
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.fillRect(0, 150, W, 2);
  } else if (id === 'tea') {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#291a12');
    g.addColorStop(1, '#140c08');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#3b2416';
    ctx.fillRect(0, 134, W, 46);
    // Sesame simit ring
    ctx.strokeStyle = '#c88234';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.arc(106, 114, 30, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#e5a852';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(106, 114, 30, 0, Math.PI * 2);
    ctx.stroke();
    // Thin-waisted çay glass
    ctx.fillStyle = '#b42f1c';
    ctx.beginPath();
    ctx.moveTo(202, 78); ctx.quadraticCurveTo(210, 104, 200, 134);
    ctx.lineTo(234, 134); ctx.quadraticCurveTo(224, 104, 232, 78);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,245,230,0.65)';
    ctx.lineWidth = 2;
    ctx.stroke();
    // Rising steam curls
    ctx.strokeStyle = 'rgba(255,242,220,0.42)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const sy = 70 - ((t * 22 + i * 16) % 34);
      const sx = 210 + i * 8 + Math.sin(t * 3 + i) * 5;
      ctx.beginPath();
      ctx.moveTo(sx, sy + 12);
      ctx.quadraticCurveTo(sx + 5, sy + 6, sx, sy);
      ctx.stroke();
    }
    ctx.fillStyle = '#ffd35c';
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.fillText('S-TIER BREAKFAST', 16, 26);
  } else if (id === 'taxi') {
    const g = ctx.createLinearGradient(0, 0, 0, 96);
    g.addColorStop(0, '#192952');
    g.addColorStop(1, '#e6a26e');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, 96);
    ctx.fillStyle = '#2d4b37';
    ctx.fillRect(0, 96, W, 84);
    // Road trapezoid
    ctx.fillStyle = '#484d59';
    ctx.beginPath();
    ctx.moveTo(142, 96); ctx.lineTo(178, 96); ctx.lineTo(286, 180); ctx.lineTo(34, 180);
    ctx.closePath(); ctx.fill();
    // Moving centre dashes
    ctx.fillStyle = '#ffe27a';
    for (let i = 0; i < 5; i++) {
      const u = ((t * 1.4 + i * 0.2) % 1);
      const y = 96 + u * u * 84;
      const h = 2 + u * 12;
      ctx.fillRect(158 - u * 2, y, 4 + u * 4, h);
    }
    // Yellow taxi swaying
    const tx = 132 + Math.sin(t * 2.8) * 34;
    ctx.fillStyle = '#ffd02a';
    ctx.fillRect(tx, 134, 56, 28);
    ctx.fillStyle = '#253549';
    ctx.fillRect(tx + 8, 138, 40, 10);
    ctx.fillStyle = '#ff5242';
    ctx.fillRect(tx + 4, 150, 10, 5);
    ctx.fillRect(tx + 42, 150, 10, 5);
  } else {
    // Sleeping cat on simit cart
    ctx.fillStyle = '#223149';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#b94435';
    ctx.fillRect(58, 96, 204, 62);
    ctx.fillStyle = '#f2e8d4';
    ctx.fillRect(68, 106, 184, 24);
    ctx.fillStyle = '#8a3225';
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.fillText('TAZE SİMİT · ATAEVLER', 86, 122);
    // Ginger loaf cat curled on top
    const breath = Math.sin(t * 2.4) * 2;
    ctx.fillStyle = '#e08b3c';
    ctx.beginPath();
    ctx.ellipse(160, 82 - breath * 0.4, 34, 17 + breath * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(188, 76, 13, 0, Math.PI * 2);
    ctx.fill();
    // Ears
    ctx.beginPath();
    ctx.moveTo(179, 66); ctx.lineTo(183, 56); ctx.lineTo(188, 65);
    ctx.moveTo(190, 65); ctx.lineTo(196, 56); ctx.lineTo(198, 66);
    ctx.fill();
    // Closed happy eyes & floating Zzz
    ctx.strokeStyle = '#2c190a';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(183, 76); ctx.lineTo(187, 76);
    ctx.moveTo(191, 76); ctx.lineTo(195, 76);
    ctx.stroke();
    ctx.fillStyle = '#ffe9a8';
    ctx.font = 'bold 11px system-ui, sans-serif';
    const zy = 52 - ((t * 16) % 24);
    ctx.fillText('zZz', 206 + Math.sin(t * 2) * 4, zy);
  }
  if (!playing) {
    ctx.fillStyle = 'rgba(6,10,18,0.45)';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(146, 70); ctx.lineTo(146, 110); ctx.lineTo(182, 90);
    ctx.closePath(); ctx.fill();
  }
}

export function buildVideo(body, ctx = {}) {
  const chip = ctx.chip || null;
  const info = loungeInfo(ctx.G);
  const videos = makeVideos(info);
  const liked = new Set();
  let cat = 'All';
  let active = videos[0];
  let playing = true;
  let playT = 0;
  let raf = 0;
  let last = 0;
  let disposed = false;

  body.innerHTML = `
    <div class="arc-vid">
      <div class="arc-vid-top">
        <div class="arc-vid-brand">Klip<span>Tube</span> <small>Bursa</small></div>
        <div class="arc-vid-cats" data-cats></div>
      </div>
      <div class="arc-vid-body">
        <div class="arc-vid-stage">
          <div class="arc-vid-screen">
            <canvas class="arc-vid-canvas" width="320" height="180" data-vcanvas></canvas>
            <div class="arc-vid-ctrl">
              <button type="button" tabindex="-1" class="arc-mini-btn" data-vact="toggle">Pause</button>
              <div class="arc-vid-bar"><div class="arc-vid-prog" data-vprog></div></div>
              <span class="arc-vid-dur" data-vdur>0:42</span>
            </div>
          </div>
          <div class="arc-vid-meta">
            <h3 class="arc-vid-title" data-vtitle></h3>
            <div class="arc-vid-row">
              <span class="arc-vid-chan" data-vchan></span>
              <button type="button" tabindex="-1" class="arc-mini-btn arc-vid-like" data-vact="like"></button>
            </div>
            <p class="arc-vid-desc" data-vdesc></p>
            <div class="arc-vid-comments" data-vcomm></div>
          </div>
        </div>
        <div class="arc-vid-list" data-vlist></div>
      </div>
    </div>`;

  const q = (sel) => body.querySelector(sel);
  const catsEl = q('[data-cats]');
  const vCanvas = q('[data-vcanvas]');
  const vCtx = vCanvas.getContext('2d');
  const vProg = q('[data-vprog]');
  const vDur = q('[data-vdur]');
  const vToggle = q('[data-vact="toggle"]');
  const vTitle = q('[data-vtitle]');
  const vChan = q('[data-vchan]');
  const vLike = q('[data-vact="like"]');
  const vDesc = q('[data-vdesc]');
  const vComm = q('[data-vcomm]');
  const vList = q('[data-vlist]');

  const CATS = ['All', 'Gaming', 'Ataevler', 'Football', 'Street'];

  function renderCats() {
    catsEl.innerHTML = '';
    for (const c of CATS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.tabIndex = -1;
      b.className = 'arc-vid-cat' + (c === cat ? ' is-on' : '');
      b.textContent = c;
      b.addEventListener('click', () => {
        chip?.sfx('click');
        cat = c;
        renderCats();
        renderList();
      });
      catsEl.appendChild(b);
    }
  }

  function renderActive() {
    vTitle.textContent = active.title;
    vChan.textContent = `${active.channel} · ${active.views} views · ${active.when}`;
    const isLiked = liked.has(active.id);
    const count = active.likes + (isLiked ? 1 : 0);
    vLike.textContent = `${isLiked ? '★ Liked' : '☆ Like'} (${count.toLocaleString('en-US')})`;
    vLike.classList.toggle('is-liked', isLiked);
    vDesc.textContent = active.desc;
    vDur.textContent = active.dur;
    vToggle.textContent = playing ? 'Pause' : 'Play';
    vComm.innerHTML = '';
    for (const cm of active.comments) {
      const row = document.createElement('div');
      row.className = 'arc-vid-cm';
      const b = document.createElement('b');
      b.textContent = cm.who;
      const sp = document.createElement('span');
      sp.textContent = cm.text;
      row.appendChild(b);
      row.appendChild(sp);
      vComm.appendChild(row);
    }
  }

  function renderList() {
    vList.innerHTML = '';
    const shown = cat === 'All' ? videos : videos.filter((v) => v.cat === cat);
    for (const v of shown) {
      const card = document.createElement('button');
      card.type = 'button';
      card.tabIndex = -1;
      card.className = 'arc-vid-item' + (v.id === active.id ? ' is-on' : '');
      card.innerHTML = '<canvas class="arc-vid-thumb" width="96" height="54"></canvas><span class="arc-vid-imeta"><b class="arc-vid-ititle"></b><i class="arc-vid-isub"></i></span>';
      const tc = card.querySelector('.arc-vid-thumb').getContext('2d');
      if (tc) {
        tc.save();
        tc.scale(96 / 320, 54 / 180);
        drawVideoFrame(tc, v.id, 1.4, true);
        tc.restore();
      }
      card.querySelector('.arc-vid-ititle').textContent = v.title;
      card.querySelector('.arc-vid-isub').textContent = `${v.channel} · ${v.views} · ${v.dur}`;
      card.addEventListener('click', () => {
        chip?.sfx('click');
        active = v;
        playing = true;
        playT = 0;
        renderActive();
        renderList();
      });
      vList.appendChild(card);
    }
  }

  vToggle.addEventListener('click', () => {
    chip?.sfx('click');
    playing = !playing;
    vToggle.textContent = playing ? 'Pause' : 'Play';
  });

  vCanvas.addEventListener('click', () => {
    chip?.sfx('click');
    playing = !playing;
    vToggle.textContent = playing ? 'Pause' : 'Play';
  });

  vLike.addEventListener('click', () => {
    chip?.sfx('coin');
    if (liked.has(active.id)) liked.delete(active.id);
    else liked.add(active.id);
    renderActive();
  });

  function loop(now) {
    if (disposed) return;
    raf = requestAnimationFrame(loop);
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
    last = now;
    if (playing) playT = (playT + dt) % 12;
    if (vCtx) drawVideoFrame(vCtx, active.id, playT, playing);
    vProg.style.width = `${Math.round((playT / 12) * 100)}%`;
  }

  renderCats();
  renderActive();
  renderList();
  raf = requestAnimationFrame(loop);

  return () => {
    disposed = true;
    if (raf) cancelAnimationFrame(raf);
  };
}

/* ---------- Retro Corner: affectionate throwback to the old corner café ---------- */

function drawRetroWallpaper(canvas) {
  const x = canvas.getContext('2d');
  if (!x) return;
  const bands = ['#14213f', '#1d3158', '#2d4773', '#4d618d', '#8a7d9e', '#d29074', '#eeb27a'];
  const bh = Math.ceil(90 / bands.length);
  bands.forEach((col, i) => {
    x.fillStyle = col;
    x.fillRect(0, i * bh, 260, bh + 1);
  });
  x.fillStyle = '#ffe3a6';
  x.beginPath();
  x.arc(192, 62, 20, 0, Math.PI * 2);
  x.fill();
  x.fillStyle = '#31406a';
  x.beginPath();
  x.moveTo(0, 92); x.lineTo(44, 68); x.lineTo(94, 80); x.lineTo(132, 54);
  x.lineTo(186, 82); x.lineTo(260, 68); x.lineTo(260, 120); x.lineTo(0, 120);
  x.closePath(); x.fill();
  x.fillStyle = '#e8eef6';
  x.beginPath();
  x.moveTo(122, 61); x.lineTo(132, 54); x.lineTo(143, 62); x.lineTo(132, 66);
  x.closePath(); x.fill();
  x.fillStyle = '#1a2338';
  x.fillRect(0, 98, 260, 42);
  x.fillStyle = '#c94a3a';
  x.fillRect(108, 76, 52, 16);
  x.fillStyle = '#f4ecd8';
  x.font = 'bold 9px "Courier New", monospace';
  x.fillText('CİVCİV', 115, 87);
}

const ARCHIVE_THREADS = [
  {
    cat: 'Market',
    title: 'Is the Ataevler market Saturday or Sunday?',
    posts: [
      { who: 'Emekli_Usta', text: 'Sixty years I have shopped on Sunday. Now a nephew waves a leaflet about Saturday.' },
      { who: 'Cayci_Baba', text: 'I went on Saturday. It was not there. I drank three teas and went home. You cannot buy tomatoes from a leaflet.' },
    ],
  },
  {
    cat: 'Parking',
    title: 'Still no space in the site car park',
    posts: [
      { who: 'Yeni_Komsu', text: 'Came home at nine. Fourteen cars, twelve spaces. Explain.' },
      { who: 'Sakin_35', text: 'One is a Shaheen nobody will admit to owning. He parks by ear.' },
    ],
  },
  {
    cat: 'Street',
    title: 'Did Bıyık the cat move to the bakery?',
    posts: [
      { who: 'Kedi_Gonullu', text: 'Bıyık was not on the corner today. Sarman pretended not to know me.' },
      { who: 'Cayci_Baba', text: 'Better shade by the bakery, shorter walk to the milk crates. He sends his regards.' },
    ],
  },
  {
    cat: 'Building',
    title: 'Which way do the new balconies face?',
    posts: [
      { who: 'Sakin_35', text: 'A balcony facing a wall is just a cupboard with a view.' },
      { who: 'Oguz_Pro', text: 'Like Concrete Block: balcony faces out, floor clears. Buried balcony stays forever.' },
    ],
  },
];

export function buildRetro(body, ctx = {}) {
  const chip = ctx.chip || null;
  const info = loungeInfo(ctx.G);
  let openThread = null;

  body.innerHTML = `
    <div class="arc-retro">
      <div class="arc-retro-win">
        <div class="arc-retro-bar">
          <span>Classic Blue-Bar Desktop — Civciv Museum Snapshot</span>
          <span class="arc-retro-badge">READ-ONLY ARCHIVE</span>
        </div>
        <div class="arc-retro-grid">
          <div class="arc-retro-left">
            <canvas class="arc-retro-wall" width="260" height="140" data-rwall></canvas>
            <div class="arc-retro-plaque">
              <h4>How this place started</h4>
              <p>Twelve years ago Civciv was a smoky corner room with beige towers, a cable stapled across the ceiling, a sticky ball mouse, and an hour that cost loose pocket change. Today we have 240Hz monitors, gigabit fibre, and contactless top-ups — but we kept the hatch to the teahouse next door, because some infrastructure cannot be improved.</p>
              <div class="arc-retro-specs">
                <span>Then: loose coins/hr · sticky mouse · cable (sometimes)</span>
                <span>Now: ${fmtTL(info.hourRate)}/hr · 240Hz OLED · 1 Gbps fibre · tea ${fmtTL(info.teaPrice)}</span>
              </div>
            </div>
          </div>
          <div class="arc-retro-right">
            <div class="arc-retro-head">
              <b>Archived Ataevler Board</b>
              <button type="button" tabindex="-1" class="arc-mini-btn" data-rback hidden>Back to list</button>
            </div>
            <div class="arc-retro-board" data-rboard></div>
          </div>
        </div>
      </div>
    </div>`;

  const wall = body.querySelector('[data-rwall]');
  if (wall) drawRetroWallpaper(wall);
  const board = body.querySelector('[data-rboard]');
  const backBtn = body.querySelector('[data-rback]');

  function renderBoard() {
    board.innerHTML = '';
    if (!openThread) {
      backBtn.hidden = true;
      ARCHIVE_THREADS.forEach((t, i) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.tabIndex = -1;
        b.className = 'arc-retro-thread';
        b.innerHTML = `<span class="arc-rt-no">0${i + 1}</span><span class="arc-rt-mid"><small></small><b></b></span>`;
        b.querySelector('small').textContent = t.cat;
        b.querySelector('b').textContent = t.title;
        b.addEventListener('click', () => {
          chip?.sfx('click');
          openThread = t;
          renderBoard();
        });
        board.appendChild(b);
      });
      const foot = document.createElement('div');
      foot.className = 'arc-retro-foot';
      foot.textContent = 'Preserved from the old corner café server. Everybody moved to building chat groups, still arguing about the same car park.';
      board.appendChild(foot);
    } else {
      backBtn.hidden = false;
      const h = document.createElement('h4');
      h.className = 'arc-retro-th';
      h.textContent = openThread.title;
      board.appendChild(h);
      for (const p of openThread.posts) {
        const row = document.createElement('div');
        row.className = 'arc-retro-post';
        const w = document.createElement('b');
        w.textContent = p.who;
        const tx = document.createElement('p');
        tx.textContent = p.text;
        row.appendChild(w);
        row.appendChild(tx);
        board.appendChild(row);
      }
    }
  }

  backBtn.addEventListener('click', () => {
    chip?.sfx('click');
    openThread = null;
    renderBoard();
  });

  renderBoard();
  return () => {
    openThread = null;
  };
}

// Keep legacy export names as aliases in case any module references them.
export const buildMsm = buildChat;
export const buildForum = buildRetro;
