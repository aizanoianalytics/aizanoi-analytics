import * as THREE from '../vendor/three.module.min.js';
import { G, clamp } from '../core/g.js';
import { BEYOND } from '../data/bursaray.js';
import { STAIR, WELL } from '../world/landmarks/overpass.js';
import { showDepartures } from '../world/landmarks/boards.js';
import { buildPlaces } from './places.js';
import { busFare, minibusFare, railFare, railRefund, taxiFare, tl } from './transit/fares.js';
import { EARLY, OPEN, REACH, Press, WalkIn, WalkOut, ahead, doorText, field, gateText, hhmm, nextTrain, owed, platformText, rideText, side, step, walkNet, wayText, why } from './transit/flow.js';
import { BLOCK, CAR, DWELL, GAP, carPose, clock, doorAmount, entryAge, following, platformPoint, runAt } from './transit/railway.js';
import { NEAR, RailFleet } from './transit/fleet.js';
import { halfPose } from './transit/train.js';
import { RoadFleet, taxiRoute } from './transit/road-fleet.js';
import { curb, dist, laneAt, mainRoad, stopCentre, stopLegs } from './transit/roads.js';
import { busBoard } from './transit/view.js';

const DAY = 1440;
const dateOf = (day) => new Date(day * 86400000);
const HUBS = ['station_ata', 'station_bes', 'station_fsm', 'station_nil', 'station_bag', 'station_ihs', 'station_kar', 'station_kuc', 'taxi_nilufer', 'taxi_stadyum', 'cali_square', 'yaylacik_square'];
const names = { station_ata: 'Ataevler / 23 Nisan', station_bes: 'Beşevler / Barış' };
const stationName = (s) => names[s.id] ?? s.name;
const destinations = ['M2 Kestel', 'M2 Uludağ Üniversitesi', 'M1 Arabayatağı', 'M1 Geçit/Balat'];
const RING = '#46d9b4';
const safe = (p) => p && { x: p.x, z: p.z, heading: p.heading ?? 0, ...(Number.isFinite(p.y) ? { y: p.y } : {}) };
const origin = (p) => ({ ...safe(p.pos), heading: p.heading ?? 0 });
const taxiMeter = (r) => taxiFare(r.date, r.metres);
const hintKey = () => G.input?.label?.('interact') ?? 'E';
const dates = () => G.sky?.date ?? new Date(G.state?.date ?? Date.UTC(2024, 4, 11));
const localTime = () => +dates() + (G.sky?.hour ?? G.state?.hour ?? 0) * 3600000;
const hit = (name) => !G.phone?.shown && G.input?.hit?.(name);
const atHeight = (p, q, r, h = 1.8) => dist(p, q) < r && (q.y == null || Math.abs(p.y - q.y) < h);

function relocate(player, p) {
  player.teleport?.(p.x, p.z, p.heading ?? player.heading);
  if (Number.isFinite(p.y)) player.pos.y = G.world.height(p.x, p.z, p.y);
}

function offset(p, x, y, z) {
  const s = Math.sin(p.heading), c = Math.cos(p.heading);
  return { x: p.x + c * x + s * z, y: p.y + y - z * Math.tan(-(p.pitch ?? 0)), z: p.z - s * x + c * z };
}

function overlay(className, position) {
  const layer = G.ui?.layer?.(className);
  if (!layer) return null;
  layer.style.pointerEvents = 'none';
  const box = document.createElement('div');
  Object.assign(box.style, {
    position: 'absolute', padding: '9px 13px', background: 'rgba(15,22,25,.91)', color: '#f5edda',
    border: '1px solid #657474', borderRadius: '4px', font: '600 14px system-ui, sans-serif', ...position,
  });
  layer.append(box);
  return { layer, box };
}

function service(line, day) {
  if (line.lead) return following(line, service(line.lead, day));
  const weekday = dateOf(day).getUTCDay();
  const east = line.index === 0;
  const anchor = line.stops.find(({ station }) => station.id === 'station_ata') ?? line.stops[0];
  const first = east ? 360 : 339;
  const last = DAY + (east ? 13 : 39) + (weekday === 6 ? 60 : 0);
  const out = [];
  // One game minute is one simulation second; keep only slots a train can safely occupy.
  for (let min = first, prev = -Infinity; min <= last; min += weekday === 0 ? 10 : min < 600 || min >= 960 && min < 1215 ? 8 : min < 1215 ? 9 : 16) {
    if (min - prev < BLOCK || last - min < BLOCK) continue;
    out.push(min);
    prev = min;
  }
  out.push(last);
  return out.map((min, i) => ({ line, start: day * DAY + min - anchor.arrival, model: i % 3 ? 'metro_b' : 'metro_a', count: 2 }));
}

class LocalRail extends RailFleet {
  update(now, focus, ride, dt) {
    const day = Math.floor(now / DAY);
    if (this.day !== day) {
      this.day = day;
      this.cache = this.lines.flatMap((line) => [-1, 0, 1].flatMap((d) => service(line, day + d)));
    }
    super.update(now, focus, ride, dt);
    if ((this.boards = (this.boards ?? 0) - dt) > 0) return;
    this.boards = 0.5;
    const station = this.world.stations?.find((s) => dist(s, focus) < 110);
    if (station) showDepartures({ name: stationName(station), time: hhmm(Math.floor(now)), rows: this.departures(station, now) });
  }

  /** The next two trains of both lines, as they stand on the board. */
  departures(station, now) {
    return this.lines.filter((line) => line.stops.some((s) => s.station === station)).flatMap((line) => {
      const { arrival } = line.stops.find((s) => s.station === station);
      const [name, ...to] = destinations[line.index].split(' ');
      const trips = this.cache.filter((t) => t.line === line && t.start + arrival + DWELL - 2 >= now && t.start + arrival - now < 600).slice(0, 2);
      return trips.map(({ start }) => [name, to.join(' '), start + arrival <= now ? 'Peronda' : hhmm(start + arrival)]);
    });
  }

  /** Both directions of a station: the next train and the side of the platform it comes to. */
  rows(station, now) {
    const [a, b] = station.platforms;
    return this.lines.flatMap((line) => {
      const stop = line.stops.find((s) => s.station === station);
      if (!stop) return [];
      const [to, from] = station.stops[0].track === line.index ? [a, b] : [b, a];
      const trips = this.cache.filter((t) => t.line === line);
      const next = nextTrain(trips.map((t) => t.start), stop.arrival, DWELL, now);
      const trip = next && trips.find((t) => t.start + stop.arrival === next.at);
      return [{ name: destinations[line.index], next, stop, trip, dx: to.x - from.x, dz: to.z - from.z }];
    });
  }

  /** The door of a coming train nearest to somebody on the platform, where it will stand. */
  berth({ stop, trip }, pos) {
    if (!trip) return null;
    const stands = (trip.stands ??= new Map());
    if (!stands.has(stop)) {
      const cars = Array.from({ length: trip.count }, (_, i) => carPose(this.world, trip.line.track, stop.s - i * GAP));
      stands.set(stop, { model: trip.model, open: 1, state: { stop }, cars });
    }
    return this.boarding(stands.get(stop), pos, 130);
  }
}

const busChange = Date.UTC(2025, 3, 22);

function busStops(world, points) {
  const stops = [];
  /** Metres a bus drives from one stop to the next, infinite when it cannot. */
  const way = (a, b) => (stopLegs(world, laneAt(a), b, laneAt(a).heading, true) ?? [{ road: { length: Infinity } }]).reduce((m, l) => m + l.road.length, 0);
  const ahead = (s, p) => {
    const c = laneAt(s);
    return (world.route(c.x, c.z, p.x, p.z, { heading: c.heading, oneway: true }) ?? []).reduce((m, l) => m + l.road.length, 0);
  };
  /** Whether the road goes on beyond the stop: in a dead end the bus would have to turn round between the kerbs. */
  const through = ({ road, side }) => world.out[side > 0 ? road.b : road.a].some((e) => e.road !== road && e.road.cls !== 'service' && e.road.width >= 5.4);
  for (const [i, p] of points.entries()) {
    if (!p) continue;
    const near = world.stops.filter((s) => dist(p, s) < 380 && through(s) && stops.every((q) => q.road !== s.road && dist(q, s) > 95))
      .sort((a, b) => dist(a, p) - dist(b, p));
    // The right side of the street matters: a stop that sends the bus round the houses loses to one a little further off.
    const next = points.slice(i + 1).find(Boolean) ?? points[0];
    const stop = !stops.length ? near[0] : near.slice(0, 10)
      .map((s) => ({ s, home: way(s, stops[0]), cost: dist(s, p) + 0.5 * way(stops.at(-1), s) + 0.5 * ahead(s, next) }))
      .filter((q) => q.home < Infinity && q.cost < Infinity).sort((a, b) => a.cost - b.cost)[0]?.s;
    if (stop) stops.push(stop);
  }
  return stops;
}

/** Feeder buses between the railway and the villages: name, destination and the points they pass, out and back. */
const VILLAGE_LINES = [
  ['B32', 'Yaylacık', ['station_kuc', [-1800, 2660], [-2900, 4000], [-3900, 4620], 'yaylacik_square', [-3800, 5450], [-2580, 3640]]],
  ['B32A', 'Çalı', ['station_kuc', [-1150, 2250], [-2350, 3400], [-3480, 4400], 'cali_square', [-3150, 5000], [-1600, 2450]]],
  ['B33', 'Demirci', ['station_kuc', [-900, 2100], [-1600, 3500], [-1650, 4720], [-1300, 2900]]],
];

class LocalRoad extends RoadFleet {
  constructor(world, places) {
    super(world, places);
    const [old] = this.lines;
    const ata = places.station_ata ?? world.stations.find((s) => s.id === 'station_ata');
    const west = ata && { x: ata.x - 230, z: ata.z };
    // R5 §5.2: the playable part of the revised B9 runs via FSM, Nilüfer Hatun and Ata.
    const stops = busStops(world, [places.fsm, { x: 677, z: 243 }, { x: -562, z: 140 }, ata, west]);
    this.lines = [
      { ...old, name: 'B8', destination: 'Nilüfer İstasyonu', color: '#e4ebdf' },
      { name: 'B9', destination: 'Küçük Sanayi İstasyonu', color: '#e4ebdf', stops },
      ...VILLAGE_LINES.map(([name, destination, ids]) => ({
        name, destination, color: '#e4ebdf', stops: busStops(world, ids.map((p) => (typeof p === 'string' ? places[p] : { x: p[0], z: p[1] }))),
      })),
    ];
  }

  spawnBus(line, index, focus) {
    if (line.stops.length < 2 || line.name === 'B9' && +dates() < busChange) return;
    const picks = line.stops.map((stop, i) => ({ stop, i, d: dist(stop, focus) })).sort((a, b) => a.d - b.d);
    for (const { stop, i, d } of picks) {
      if (d > NEAR - 12) return;
      const rec = this.newCar('citybus', laneAt(stop), { color: line.color, board: 14 });
      if (!rec) continue;
      busBoard(rec.car.look, `${line.name}  ${line.destination.toLocaleUpperCase('tr')}`);
      Object.assign(rec, { line, i });
      this.waitAt(rec, 7 + index * 2);
      return;
    }
  }
}

export class Transit {
  constructor() {
    this.world = G.world;
    this.places = G.places ?? buildPlaces(this.world);
    this.rail = new LocalRail(this.world);
    this.road = new LocalRoad(this.world, this.places);
    this.ride = null;
    this.busy = null;
    this.hint = '';
    this.cool = 0;
    this.press = new Press();
    this.walkIn = new WalkIn();
    this.walkOut = new WalkOut();
    this.off = [
      G.on('newGame', () => this.reset(false)),
      ...['death', 'arrested', 'missionStart', 'switchChar'].map((event) => G.on(event, () => this.interrupt(event))),
      G.on('stars', () => {
        if (!G.police?.level) return;
        this.cancelChoice();
        const r = this.ride;
        if (!r?.rec || r.kind === 'rail' || r.exit) return;
        r.exit = true;
        this.pullOver(r);
        this.showNotice('The police are after this vehicle. The driver is pulling over.', 'Driver');
      }),
      G.on('call:taxi', (e) => { if (G.player && !this.ride) this.hail(G.player.pos, 'taxi', false, e?.destination); }),
    ];
    this.signs = this.road.ranks.map((p) => this.makeRank(p)).filter(Boolean);
    this.pins = this.road.ranks.map((p) => G.map?.blip?.({ x: p.x, z: p.z, category: 'transport', color: '#e0b935', label: p.label })).filter(Boolean);
  }

  makeRank(p) {
    if (!G.scene || typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 112;
    const c = canvas.getContext('2d');
    c.fillStyle = '#e8bc32'; c.fillRect(0, 0, 256, 112);
    c.strokeStyle = '#312822'; c.lineWidth = 6; c.strokeRect(6, 6, 244, 100);
    c.fillStyle = '#282621'; c.textAlign = 'center';
    c.font = 'bold 47px sans-serif'; c.fillText('TAKSİ', 128, 55);
    c.font = 'bold 23px sans-serif'; c.fillText('ÇAĞRI NOKTASI', 128, 85);
    const group = new THREE.Group();
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const face = new THREE.MeshStandardMaterial({ map, roughness: 0.74 });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.08, 0.47), face);
    const back = new THREE.Mesh(sign.geometry, face);
    const head = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.49, 0.05), new THREE.MeshStandardMaterial({ color: 0x574827, roughness: 0.61 }));
    const pole = new THREE.Mesh(new THREE.BoxGeometry(0.075, 1.84, 0.075), new THREE.MeshStandardMaterial({ color: 0x45494a }));
    const call = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.24, 0.16), new THREE.MeshStandardMaterial({ color: 0x52645a, roughness: 0.67 }));
    const button = new THREE.Mesh(new THREE.SphereGeometry(0.038, 12, 6), new THREE.MeshStandardMaterial({ color: 0xe5f2a7, emissive: 0x8fa747, emissiveIntensity: 0.7 }));
    head.position.y = 2.06;
    sign.position.set(0, 2.06, 0.026);
    back.position.set(0, 2.06, -0.026);
    back.rotation.y = Math.PI;
    pole.position.y = 0.92;
    call.position.set(0, 1.25, 0);
    button.position.set(0, 1.27, -0.079);
    group.add(sign, back, head, pole, call, button);
    group.position.set(p.x, this.world.height(p.x, p.z), p.z);
    group.rotation.y = p.heading;
    G.scene.add(group);
    return group;
  }

  ledger(create = true) {
    const flags = G.state?.flags, char = G.state?.char;
    if (!flags || !char) return this.local ??= {};
    if (!create) return flags.transit?.[char];
    return (flags.transit ??= {})[char] ??= {};
  }

  reset(load) {
    this.cancelChoice();
    this.lead();
    this.out = null;
    this.end(null, true, false);
    this.rail.clear();
    this.road.clear();
    const record = this.ledger(false);
    if (load && record?.journey && G.player) {
      const { point, fare, rail } = record.journey;
      relocate(G.player, point);
      if (rail && this.resumeRail(rail, point)) return;
      if (fare) G.econ?.spend?.(fare, 'Taxi fare');
      delete record.journey;
      G.ui?.notify?.('You are back at the last safe stop.', { title: 'Transit' });
    }
  }

  dispose() {
    this.reset(false);
    this.lead();
    this.off.forEach((unsub) => unsub());
    this.pins.forEach((pin) => pin.remove());
    const items = new Set();
    for (const sign of this.signs) {
      sign.removeFromParent();
      sign.traverse((o) => { for (const v of [o.geometry, o.material, o.material?.map]) if (v) items.add(v); });
    }
    items.forEach((o) => o.dispose());
  }

  /** `free`: a line to read, there is nothing to press. */
  prompt(text = '', free = false) {
    const key = text ? free ? '' : hintKey() : null; // another one once the gamepad is picked up
    if (text === this.hint && key === this.hintKey) return;
    this.hint = text;
    this.hintKey = key;
    if (G.ui?.prompt) G.ui.prompt(key, text);
    else if (text) G.ui?.help?.(key ? `${key} · ${text}` : text, 4);
  }

  showNotice(message, title = 'Transit') { G.ui?.notify?.(message, { title }); }

  announce(tr, en, seconds = 4.6) {
    if (G.settings?.subtitles === false) return;
    this.sub?.layer.remove();
    this.sub = overlay('transit-announcement', { left: '50%', bottom: '17%', width: 'max-content', maxWidth: 'min(82vw, 680px)', transform: 'translateX(-50%)', textAlign: 'center' });
    if (!this.sub) return G.ui?.subtitle?.('BursaRay', `${tr}\n${en}`, seconds);
    this.sub.box.append(document.createTextNode(tr), document.createElement('br'), document.createTextNode(en));
    this.sub.until = seconds;
  }

  begin(r) {
    const p = G.player;
    if (!p || G.missions?.active || G.police?.level || this.ride || p.vehicle) return false;
    r.player = p;
    r.ledger = this.ledger();
    r.safe ??= origin(p);
    this.remember(r);
    this.ride = r;
    // The picture comes along instead of jumping.
    r.look = G.camera && { t: 0, at: G.camera.position.clone(), to: G.camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(8).add(G.camera.position) };
    this.calling = null;
    this.lead();
    this.out = null;
    p.control?.(false);
    p.play?.('sit', { loop: true });
    this.prompt();
    return true;
  }

  end(point, unlock = true, pay = true) {
    const r = this.ride;
    if (!r) return;
    this.ride = null;
    this.cancelChoice();
    this.meter?.layer.remove();
    this.meter = null;
    this.sub?.layer.remove();
    this.sub = null;
    this.prompt();
    if (r.ledger) delete r.ledger.journey;
    if (r.rec) {
      const i = r.rec.car.riders.indexOf(r.player);
      if (i >= 0) r.rec.car.riders.splice(i, 1);
      if (pay && r.rec.kind === 'taxi' && r.date) G.econ?.spend?.(Math.min(G.econ.balance, taxiMeter(r)), 'Taxi fare');
    }
    if (r.player === G.player) {
      if (point) relocate(r.player, point);
      G.peds?.hitWait?.set?.(r.player, (G.time ?? 0) + 1.2);
      r.player.invisible = false;
      r.player.control?.(unlock);
      if (unlock) r.player.play?.('idle', { loop: true });
      // The picture follows him out instead of jumping.
      if (point && r.film !== true && !r.inside && unlock) G.cam?.glide?.();
    }
    G.cam?.film?.stop();
    this.cool = 0.55;
  }

  interrupt(event) {
    const r = this.ride;
    this.cancelChoice();
    if (!r) return;
    const stillAboard = !r.held || dist(r.held, r.player.pos) < 2;
    this.end(event === 'missionStart' && stillAboard ? r.safe : null, true, true);
  }

  cancelChoice() {
    const token = this.busy;
    if (!token) return;
    this.busy = null;
    token.abort();
    if (token.black) G.ui?.fade?.(false, 0.24);
  }

  async modal(fn) {
    if (this.busy || !G.ui?.choice) return;
    const token = new AbortController();
    this.busy = token;
    this.prompt();
    try { await fn(token); }
    catch (e) { if (!token.signal.aborted) console.error('Transit interaction', e); }
    finally { if (this.busy === token) this.cancelChoice(); }
  }

  remember(r, point, fare = 0) {
    if (point) r.safe = safe(point);
    const value = { point: r.safe, fare };
    if (r.trip) {
      const { line, start, model, count } = r.trip;
      value.rail = { line: line.index, start, model, count, car: r.index, station: r.stop?.id ?? null, inside: !!r.inside, calls: r.calls, ticket: r.ticket, remote: r.remote ?? null };
    }
    r.ledger.journey = value;
  }

  resumeRail(saved, point) {
    if (!G.sky || !saved.ticket || !['metro_a', 'metro_b'].includes(saved.model)) return false;
    const line = this.rail.lines[saved.line];
    const now = clock(G.sky), age = now - saved.start;
    if (!line || !Number.isFinite(age) || age < 0 || age >= line.duration || (saved.count !== 1 && saved.count !== 2) ||
      !Number.isInteger(saved.car) || saved.car < 0 || saved.car >= saved.count) return false;
    // The timetable may have moved by some seconds since the game was saved: aboard the train that runs now.
    const day = Math.floor(now / DAY);
    const run = [-1, 0, 1].flatMap((d) => service(line, day + d)).reduce((b, t) => (Math.abs(t.start - saved.start) < Math.abs(b.start - saved.start) ? t : b));
    const start = Math.abs(run.start - saved.start) < 45 && now >= run.start && now - run.start < line.duration ? run.start : saved.start;
    const trip = { line, start, model: saved.model, count: saved.count };
    const stop = this.world.stations.find((s) => s.id === saved.station);
    const r = { kind: 'rail', trip, index: saved.car, inside: saved.inside, stop, calls: saved.calls, ticket: saved.ticket, remote: saved.remote, safe: point };
    if (!this.begin(r)) return false;
    this.holdRail(r, now);
    return true;
  }

  /** One key at turnstile, machine or door: a journey is loaded and tapped in. False without the money. */
  pay(st) {
    const ledger = this.ledger();
    if (!ledger.ticket) {
      const price = railFare(dates());
      if (!G.econ?.spend?.(price, 'BursaKart · BursaRay')) return false;
      ledger.ticket = { paid: price, date: +dates() };
      G.audio?.ui?.('cash');
    } else G.audio?.ui?.('ok');
    Object.assign(ledger.ticket, { station: st.id, tapped: true }); // one that was never used is good at any station
    return true;
  }

  /** Pays and stands behind the turnstile, on the side of the way to the trains. */
  goThrough(st, post) {
    if (!this.pay(st)) return;
    const p = G.player, to = post && this.wayTo(st, 'in', p.pos);
    if (!to) return;
    const dx = to.x - post.x, dz = to.z - post.z, d = Math.hypot(dx, dz) || 1;
    if ((p.pos.x - post.x) * dx + (p.pos.z - post.z) * dz > 0.5 * d) return;
    const past = (post.r ?? 0) + 0.6;
    const spot = { x: post.x + dx / d * past, z: post.z + dz / d * past };
    if (!this.world.solid.push(spot, 0.4, p.pos.y)) p.teleport?.(spot.x, spot.z, Math.atan2(dx, dz), p.pos.y);
  }

  boardTrain(train, board) {
    if (!this.pay(board.station)) return;
    const wallet = this.ledger(), { ticket } = wallet, p = G.player;
    const rail = { line: train.line, start: train.start, model: train.model, count: train.count };
    const from = { x: p.pos.x, y: p.pos.y, z: p.pos.z };
    const r = { kind: 'rail', trip: rail, index: board.index, stop: board.station, from: board.station, calls: 0, ticket, safe: safe(board.point) };
    if (!this.begin(r)) return;
    delete wallet.ticket;
    this.press.take();
    this.walkOut.held = true;
    // Through the door first, then to the seat.
    const car = train.cars[board.index];
    const dx = car.x - board.point.x, dz = car.z - board.point.z, sn = Math.sin(car.heading), cs = Math.cos(car.heading);
    const across = dx * cs - dz * sn;
    r.enter = { t: 0, from, to: { x: board.point.x + cs * across * 0.8, y: board.point.y, z: board.point.z - sn * across * 0.8 } };
    p.play?.('walk', { loop: true });
    if (!this.told) this.showNotice(`${G.input?.label?.('camera') ?? 'V'} switches view: behind, from the seat, as in a film.`, 'BursaRay');
    this.told = true;
    G.audio?.play?.('metro_chime', { at: car, volume: 0.4 });
  }

  exitRail(r, stop) {
    const point = platformPoint(r.pose, stop, 1.4, this.world);
    const wallet = r.ledger, refund = railRefund(r.ticket.date, r.calls) + owed(wallet);
    this.end(point);
    this.walkIn.pause();
    this.press.take();
    if (!r.calls) wallet.ticket = r.ticket; // out again where he got in: the journey is still his
    else this.out = { station: stop, until: G.time + 12 };
    if (refund) {
      G.econ?.add?.(refund, 'BursaKart distance refund');
      this.showNotice(`${tl(refund)} back on your BursaKart for the short trip.`, 'BursaRay');
    }
    const way = this.wayTo(stop, r.calls ? 'out' : 'in', point);
    if (way && r.player === G.player) r.player.heading = Math.atan2(way.x - point.x, way.z - point.z);
    G.cam?.snap?.();
    if (!r.film && !r.inside) G.cam?.glide?.();
  }

  returnRail(r, now) {
    if (r.returning) return;
    this.cancelChoice();
    if (G.police?.level || G.missions?.active || !G.ui?.fade) return this.end(r.safe);
    const stops = BEYOND[r.trip.line.index];
    const remote = r.remote ?? { name: stops[0], shift: 6 };
    this.modal(async (token) => {
      r.returning = true;
      token.signal.addEventListener('abort', () => { r.returning = false; }, { once: true });
      token.black = true;
      await G.ui.fade(true, 0.55, { signal: token.signal });
      if (token.signal.aborted || this.ride !== r || G.police?.level || G.missions?.active) return;
      const line = this.rail.lines[r.trip.line.index ^ 1];
      const day = Math.floor((now + remote.shift) / DAY);
      const trip = [-1, 0, 1].flatMap((d) => service(line, day + d)).find((t) => t.start >= now + remote.shift);
      if (!trip) return this.end(r.safe);
      const at = trip.start + entryAge(line);
      G.sky.pass(Math.max(0, at - clock(G.sky)) / 60);
      r.trip = trip;
      r.index = 0;
      r.stop = r.from = null;
      r.remote = null;
      r.want = false;
      r.returning = false;
      r.calls += 2 * (stops.indexOf(remote.name) + 1);
      this.remember(r);
      this.rail.update(at, r.player.pos, trip, 0);
      this.holdRail(r, at);
      this.showNotice(`Coming back from ${remote.name} · ${destinations[line.index]}.`, 'BursaRay');
      await G.ui.fade(false, 0.65, { signal: token.signal });
      token.black = false;
    });
  }

  holdRail(r, now) {
    const trip = r.trip, t = runAt(trip.line, now - trip.start);
    if (!t) return false;
    const car = halfPose(this.world, trip.line.track, t.s - r.index * GAP);
    r.pose = car;
    this.attach(r, offset(car, 0.64, 0.98, 4.85), car.heading);
    return true;
  }

  /** The first second aboard: in at the door, then to the seat. */
  enterRail(r, dt) {
    const e = r.enter;
    if (!e) return;
    e.t += dt / 0.8;
    if (e.t >= 1) {
      r.enter = null;
      r.player.play?.('sit', { loop: true });
      return;
    }
    const k = e.t * e.t * (3 - 2 * e.t), { from, to } = e;
    this.attach(r, { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k, z: from.z + (to.z - from.z) * k }, Math.atan2(to.x - from.x, to.z - from.z));
  }

  rideRail(r, now, dt) {
    const { line } = r.trip, age = now - r.trip.start, state = runAt(line, age);
    if (state?.s >= line.track.length - 7 + r.index * GAP) return this.returnRail(r, now);
    if (!this.holdRail(r, now)) return this.returnRail(r, now);
    this.enterRail(r, dt);
    if (hit('camera') && !this.busy) { this.turnView(r); this.remember(r); }
    const next = ahead(line.stops, DWELL, age), stop = next.here ? next.stop.station : null;
    if (stop && r.stop !== stop) {
      r.stop = stop;
      r.calls++;
      this.remember(r, platformPoint(r.pose, stop, 1.4, this.world));
      this.announce(`İstasyon: ${stationName(stop)}`, `${stationName(stop)} station · doors on the platform side`);
    }
    if (this.busy) return;
    const open = doorAmount(state?.dwell) > OPEN && !r.enter, boarded = !!stop && stop === r.from;
    const walks = this.walkOut.tick(Math.hypot(G.input?.axis?.('moveX') ?? 0, G.input?.axis?.('moveY') ?? 0), open && !boarded);
    const press = hit('interact');
    if (press) G.input.eat?.('interact');
    if (open && (press || walks || r.want && !boarded)) return this.exitRail(r, stop);
    if (press && next.stop && !boarded) r.want = true;
    if (press && !next.stop) return this.returnRail(r, now);
    const { key, text } = rideText({
      line: destinations[line.index], name: next.stop && stationName(next.stop.station), here: next.here, eta: next.eta, left: next.left, last: next.last, open, boarded, want: r.want,
    }, stationName(line.stops.at(-1).station));
    this.prompt(text, !key);
  }

  boardRoad(rec) {
    const kind = rec.kind;
    if (kind === 'taxi') return this.boardTaxi(rec);
    const price = kind === 'minibus' ? minibusFare(dates()) : busFare(dates());
    if (!G.econ?.spend?.(price, kind === 'minibus' ? 'Minibus fare' : 'BursaKart · Bus')) return this.showNotice('Not enough money for the fare.');
    if (!this.begin({ kind, rec })) return void G.econ?.add?.(price, 'Fare returned');
    rec.car.riders.push(G.player);
    G.audio?.ui?.('cash');
    if (kind === 'minibus') {
      this.road.drive(rec, { roam: true }, 'roam');
      const line = ['Pass your fare forward, abi. Where are you getting off?', 'I’ll let you know when we’re somewhere I can pull over.', 'Traffic’s backing up on İzmir Yolu again. We’ll take the side streets.'];
      G.ui?.subtitle?.('Minibus driver', line[rec.car.uid % line.length] ?? line[0], 4.8);
    }
  }

  boardTaxi(rec) {
    const { car } = rec;
    const date = localTime();
    if ((G.econ?.balance ?? 0) < taxiFare(date, 0)) return this.showNotice('You cannot cover the minimum fare.', 'Taxi');
    const way = G.state?.waypoint;
    const { wish } = rec; // named on the phone
    const options = [...(way ? [{ ...way, name: 'Map waypoint' }] : []), ...Object.values(G.places ?? this.places)]
      .filter((p) => p.name && dist(car.pos, p) > 25);
    const first = (p) => (p.name === wish?.name ? 0 : p.name === 'Map waypoint' ? 1 : 2);
    options.sort((a, b) => first(a) - first(b) || a.name.localeCompare(b.name, 'tr'));
    this.modal(async (token) => {
      rec.wait = Math.max(rec.wait, 36); // for both questions
      const selected = await G.ui.choice('Taxi · Where to?', [...options.map((p) => p.name), 'Cancel'], { signal: token.signal, seconds: 20, none: options.length });
      if (token.signal.aborted || !options[selected] || rec.phase !== 'wait' || rec.car.gone || G.police?.level || this.ride || dist(car.pos, G.player.pos) > 13) return;
      const destination = options[selected];
      const stop = this.road.placeStop(destination, car);
      const route = stop && taxiRoute(car, stop);
      if (!route) return this.showNotice('I can’t get there from this road.', 'Taxi');
      const planned = taxiFare(date, route.metres);
      if (planned > G.econ.balance) return this.showNotice(`About ${tl(planned)}. You don’t have enough.`, 'Taxi');
      const method = await G.ui.choice(`${destination.name} · about ${tl(planned)}`, ['Ride', 'Skip ride', 'Cancel'], { signal: token.signal, seconds: 12, none: 2 });
      if (token.signal.aborted || rec.phase !== 'wait' || rec.car.gone || ![0, 1].includes(method) || G.police?.level || dist(car.pos, G.player.pos) > 13) return;
      const r = { kind: 'taxi', rec, date, metres: 0, last: safe(car.pos), dest: destination, planned: route.metres };
      if (!this.begin(r)) return;
      car.riders.push(r.player);
      if (method === 1) {
        const lane = laneAt(stop);
        const pos = { ...lane, y: this.world.carHeight(lane.x, lane.z) };
        const drop = destination.name === 'Map waypoint' ? curb(this.world, { pos, heading: lane.heading }) : destination;
        if (!drop) { this.end(r.safe, true, false); return this.showNotice('There is nowhere safe to drop you there.', 'Taxi'); }
        token.black = true;
        await G.ui.fade?.(true, 0.55, { signal: token.signal });
        if (token.signal.aborted || G.police?.level || G.missions?.active || r !== this.ride) return;
        r.metres = r.planned;
        G.sky?.pass?.(r.planned / 680);
        this.end(safe(drop));
        return;
      }
      this.road.drive(rec, { to: stopCentre(stop), stop });
      this.meter = overlay('transit-meter', { right: '4%', bottom: '25%', color: '#f8da76', font: '700 15px monospace', fontVariantNumeric: 'tabular-nums' });
      this.showNotice(`${destination.name} · Meter started.`, 'Taxi');
    });
  }

  attach(r, p, heading) {
    const player = r.player;
    r.held = p;
    player.pos.set(p.x, p.y, p.z);
    player.heading = heading;
    G.peds?.hitWait?.set?.(player, (G.time ?? 0) + 1);
  }

  rideRoad(r) {
    const rec = r.rec, { car } = rec, kind = rec.kind;
    if (car.gone || car.wrecked || car.health <= 0) {
      r.player.hurt?.(22);
      return this.end(this.road.roadExit(rec) ?? r.safe);
    }
    const seat = kind === 'citybus' ? [-0.536, 0.43, -0.94] : kind === 'minibus' ? [-0.56, 0.48, -0.96] : [-0.48, 0.37, -0.75];
    r.place = [seat[0], seat[2]];
    this.attach(r, car.point(...seat), car.heading);
    if (hit('camera') && !this.busy) this.turnView(r);
    if (kind === 'taxi') {
      const d = dist(r.last, car.pos);
      if (d < 10) r.metres += d;
      r.last = safe(car.pos);
      const fare = taxiMeter(r);
      if (this.meter) this.meter.box.textContent = `TAKSİ  ${tl(fare)}`;
      this.remember(r, rec.phase === 'wait' ? this.road.roadExit(rec) : null, Math.min(fare, G.econ.balance));
      if (this.busy) return;
      if (rec.phase === 'wait') {
        const point = this.road.roadExit(rec) ?? (dist(car.pos, r.dest) < 45 ? r.dest : r.safe);
        this.end(point);
        this.showNotice(`${tl(fare)} · ${r.dest.name}`, 'Taxi');
      } else if (r.exit) this.stuck(r);
      else if (hit('interact') || fare >= G.econ.balance || rec.age > 165) this.requestStop(r);
      else this.prompt('Ask the driver to pull over');
      return;
    }
    if (rec.phase === 'wait' && rec.open > 0.65 && (kind === 'citybus' || r.exit)) {
      const point = this.road.roadExit(rec) ?? r.safe;
      this.remember(r, point);
      this.prompt('Get off');
      if (hit('interact') || r.exit && rec.wait < 3) this.end(point);
    } else if (!r.exit) {
      this.prompt(kind === 'minibus' ? 'Ask to get off' : 'Press the stop button');
      if (hit('interact')) this.requestStop(r);
    } else this.stuck(r);
  }

  /** A stop was asked for. If nothing has moved for a while, the driver opens up where the bus stands. */
  stuck(r) {
    if (Math.abs(r.rec.car.speed) > 0.5) r.moved = G.time;
    const point = G.time - (r.moved ??= G.time) > 18 && this.road.roadExit(r.rec);
    this.prompt(point ? 'Get off here' : 'Stop requested');
    if (point && hit('interact')) this.end(point);
  }

  requestStop(r) {
    if (r.exit) return;
    r.exit = true;
    if (r.kind !== 'citybus') {
      const { car } = r.rec;
      const n = this.world.nearestRoad(car.pos.x, car.pos.z, (road) => road.cls !== 'trunk' && !road.link && !road.bridge && !road.tunnel && !road.round);
      const ahead = Math.max(7, 4 + car.speed * 1.5);
      if (n?.d < 9 && n.road.length > 22) {
        const dir = Math.sin(car.heading) * n.tx + Math.cos(car.heading) * n.tz > 0 ? 1 : -1;
        const s = n.s + dir * ahead;
        if (s > 4 && s < n.road.length - 4) {
          const stop = { road: n.road, s, side: dir };
          this.road.drive(r.rec, { stop, to: stopCentre(stop) });
        } else this.pullOver(r);
      } else this.pullOver(r);
    }
    G.audio?.ui?.('click');
    this.showNotice(r.kind === 'citybus' ? 'Stop requested.' : 'I’ll pull over as soon as I can.', r.kind === 'citybus' ? r.rec.line.name : 'Driver');
  }

  pullOver(r) {
    r.rec.car.stop();
    r.rec.phase = 'pull-over';
  }

  /** The station somebody is at: on its platform, at its gates or on the way there. */
  stationNear(pos, r = 70) {
    let best = null, near = r;
    for (const st of this.world.stations) {
      // No stair and no gate is farther than that from its station.
      if (dist(pos, st) > r + 260) continue;
      const { gate } = this.rail.gates.get(st.id);
      for (let i = -2; i < st.stairs.length; i++) {
        const q = i === -2 ? st : i === -1 ? gate[0] : st.stairs[i];
        const d = q ? dist(pos, q) : Infinity;
        if (d < near) { near = d; best = st; }
      }
    }
    return best;
  }

  /** The next corner on the way to the turnstile ('pay'), the platform ('in') or the street ('out'). */
  wayTo(st, kind, pos) {
    const net = (this.nets ??= new Map()).get(st) ?? walkNet((this.world.walks ?? []).filter((w) => w.some(([x, , z]) => Math.hypot(x - st.x, z - st.z) < 30) || w.some(([x, , z]) => st.stairs.some((q) => Math.hypot(x - q.x, z - q.z) < 1))));
    this.nets.set(st, net);
    const { nodes } = net, { gate } = this.rail.gates.get(st.id);
    const deck = st.platforms[0].y;
    if (kind === 'pay') {
      const post = gate.filter((q) => Math.abs(q.y1 - 1.9 - pos.y) < 2.5).sort((a, b) => dist(a, pos) - dist(b, pos))[0];
      // Not straight over the rails.
      const lat = (q) => Math.sign((q.x - st.x) * Math.cos(st.heading) - (q.z - st.z) * Math.sin(st.heading));
      const up = gate.length && gate[0].y1 - 1.9 > deck + 3; // a hall over the tracks
      if (post && (up ? dist(post, pos) < 16 : dist(post, pos) < 75 && lat(post) === lat(pos))) return { x: post.x, y: post.y1 - 1.9, z: post.z };
      if (up) kind = 'hall';
    }
    // Down the last steps of a flight: straight off its end, then the platform has its own rings.
    if (kind === 'in' && this.flight && pos.y < deck + 3) {
      const sn = Math.sin(st.heading), cs = Math.cos(st.heading);
      const off = Math.sign((pos.x - st.x) * sn + (pos.z - st.z) * cs) * (WELL + STAIR + 2.2);
      return { x: st.x + sn * off, y: deck, z: st.z + cs * off };
    }
    const ways = net[kind] ??= field(net, nodes.flatMap((n, i) => {
      const mid = Math.hypot(n.x - st.x, n.z - st.z) < 6;
      const goal = kind === 'out' ? st.stairs.some((q) => dist(n, q) < 1) : mid && (Math.abs(n.y - deck) < 1.5) === (kind !== 'hall');
      return goal ? [i] : [];
    }));
    const hall = this.world.hall;
    return step(net, ways, pos, hall?.inside(pos.x, pos.z) && Math.abs(pos.y - hall.y) < 1.5 ? 11 : 5, st.stairs);
  }

  /** Puts the green rings at these places, and takes the others away. */
  lead(...spots) {
    const rings = (this.rings ??= []);
    while (rings.length > spots.length) rings.pop().mark?.remove();
    spots.forEach((at, i) => {
      const ring = (rings[i] ??= { mark: G.marker?.({ x: at.x, y: at.y, z: at.z, r: 1.1, color: RING }) });
      if (ring.at && (ring.at.x !== at.x || ring.at.z !== at.z)) ring.mark?.set({ x: at.x, y: at.y, z: at.z });
      ring.at = at;
    });
  }

  where(pos, to) { return side(to.x - pos.x, to.z - pos.z, G.cam?.yaw ?? G.player.heading); }

  /** The ring and its words. Looked up a few times a second, since nobody runs faster than that. */
  guide(st, kind, pos) {
    if (!(G.time < this.wayAt) || this.wayKind !== kind) {
      this.wayAt = G.time + 0.2;
      this.wayKind = kind;
      const old = this.way;
      this.way = this.wayTo(st, kind, pos);
      if (this.met && this.way !== old) this.met.until = G.time + 14;
      const left = this.way && dist(pos, this.way);
      if (this.out && (this.way !== old || left < this.out.left - 1)) Object.assign(this.out, { left, until: G.time + 12 });
      this.lead(...this.way ? [this.way] : []);
    }
    return this.way ? wayText(kind, dist(pos, this.way), this.where(pos, this.way), this.way.y - pos.y) : '';
  }

  /** Everything BursaRay has to say to somebody on foot: `text` with what the key does (`free`: only to read), or a `hint` that gives way to a bus or taxi. */
  footRail(p, now, dt) {
    const { pos } = p, ledger = this.ledger(false);
    const debt = owed(ledger);
    if (debt) {
      G.econ?.add?.(debt, 'BursaKart distance refund');
      this.showNotice(`${tl(debt)} back from your last BursaRay trip.`, 'BursaKart');
    }
    const st = this.stationNear(pos);
    if (!st) { this.lead(); this.out = this.met = null; return null; }
    const ticket = !!ledger?.ticket, price = railFare(dates()), balance = G.econ?.balance ?? 0;
    if (this.board?.station !== st || Math.abs(now - this.board.now) > 0.1) this.board = { station: st, now, rows: this.rail.rows(st, now) };
    const { rows } = this.board;
    const reason = why({ rows, ticket, balance, price });
    const at = this.onStairs(st, pos) ? null : this.rail.stationAt(pos);
    // Whoever stands still for a while wants another train, not the street.
    if (this.out && (G.time > this.out.until || this.out.station !== st || G.activities?.active || st.stairs.some((q) => dist(pos, q) < 0.8))) { // some ways out cross the rails: he is led all the way over
      this.out = null;
      this.been = { station: st, until: G.time + 60 }; // not straight back to the turnstile
    }
    if (at) {
      this.holdBack(at, p);
      let train = null, door = null;
      for (const t of this.rail.live.values()) {
        const b = this.rail.boarding(t, pos, REACH, OPEN);
        if (b && (!door || b.d < door.d)) { door = b; train = t; }
      }
      this.press.tick(dt, hit('interact'));
      if (!this.out && !reason) this.berths(at, rows, pos);
      if (door && !this.out) {
        const name = destinations[train.line.index], left = DWELL - train.state.dwell;
        const poor = !ticket && balance < price;
        const vel = { x: Math.sin(p.heading) * (p.going ?? 0), z: Math.cos(p.heading) * (p.going ?? 0) }; // where he wants to go, even against a wall
        const { mouth, over } = this.mouth(at, door.point, pos, vel);
        const walks = this.walkIn.tick(dt, { x: mouth.x - pos.x, z: mouth.z - pos.z }, vel, over);
        if (!poor && (ticket && walks || !this.walkIn.rest && this.press.take())) return { act: () => this.boardTrain(train, door), now: true };
        return poor ? { text: reason ?? why({ rows, balance, price }), free: true } : { text: doorText(name, left, price, ticket) };
      }
      this.walkIn.tick(dt, null);
      if (this.out) return { text: this.guide(st, 'out', pos), free: true };
      if (reason) { this.lead(); return { text: reason, free: true }; }
      if (this.press.kept && rows.some((row) => row.next?.eta < EARLY && row.metres < REACH)) return { text: 'Train arriving · you board when the doors open', free: true };
      return { text: `${platformText(rows)}${ticket ? '' : ` · pay ${tl(price)} at the door`}`, free: true };
    }
    this.press.take();
    this.walkIn.time = 0;
    if (this.out) return { hint: this.guide(st, 'out', pos) };
    const { post, gate } = this.gateNear(pos);
    if (post && reason) return { text: reason, free: true };
    if (post && !(ticket && ledger.ticket.tapped)) return { text: gateText(price, ticket), act: () => this.goThrough(st, gate) };
    if (reason) { this.lead(); this.greet(st, reason); return null; }
    if (ticket) return { hint: this.guide(st, 'in', pos) };
    if (this.been?.station === st && G.time < this.been.until) { this.lead(); return null; }
    const text = this.guide(st, 'pay', pos);
    if (!G.activities?.active) this.greet(st, text);
    return null;
  }

  /** Nobody steps off the edge by walking. Whoever wants to be down there jumps. */
  holdBack(st, p) {
    const { pos } = p;
    if (p.onGround === false || pos.y < st.platforms[0].y - 2.6) return;
    const sn = Math.sin(st.heading), cs = Math.cos(st.heading), x = pos.x - st.x, z = pos.z - st.z;
    const lat = x * cs - z * sn, out = Math.sign(lat) || 1, over = Math.abs(lat) - (st.half(x * sn + z * cs, out) - 0.28);
    if (over > 0 && over < 0.6) { pos.x -= cs * over * out; pos.z += sn * over * out; }
  }

  /** One ring for each direction, at the nearest door of its next train. */
  berths(st, rows, pos) {
    this.wayKind = null;
    const spots = [];
    for (const row of rows) {
      const door = this.rail.berth(row, pos);
      if (!door || row.next.eta > 62) continue;
      const spot = this.mouth(st, door.point, pos, null, row.next.here ? 0.5 : 1.5).mouth; // behind the yellow line until it stands
      spot.name = row.name;
      row.metres = dist(spot, pos);
      row.where = this.where(pos, spot);
      spots.push(spot);
    }
    this.lead(...spots);
  }

  /** The flights of a hall come down in the middle of the platform. They end behind the railing, so that nobody is sent through it. */
  onStairs(st, pos) {
    const deck = st.platforms[0].y;
    if (!this.world.hall?.inside(st.x, st.z)) return false;
    const x = pos.x - st.x, z = pos.z - st.z, sn = Math.sin(st.heading), cs = Math.cos(st.heading);
    const along = Math.abs(x * sn + z * cs), lat = Math.abs(x * cs - z * sn);
    const foot = lat < 1.95 && along > WELL - 1 && along < WELL + STAIR + 1.6;
    this.flight = foot && (this.flight || pos.y > deck + 0.4);
    return this.flight || pos.y > deck + 3;
  }

  /** The middle of a door on the edge of the platform, and whether somebody is about to walk off that edge. */
  mouth(st, door, pos, vel = null, from = 0.5) {
    const sn = Math.sin(st.heading), cs = Math.cos(st.heading);
    const x = door.x - st.x, z = door.z - st.z, along = x * sn + z * cs, out = Math.sign(x * cs - z * sn) || 1;
    const lat = (st.half(along, out) - from) * out;
    return {
      mouth: { x: st.x + sn * along + cs * lat, y: door.y, z: st.z + cs * along - sn * lat },
      over: !!vel && ((pos.x - st.x) * cs - (pos.z - st.z) * sn) * out > Math.abs(lat) + 0.1 && (vel.x * cs - vel.z * sn) * out > 0.4,
    };
  }

  /** The turnstile or machine within reach. */
  gateNear(pos) {
    for (const { machine, gate } of this.rail.gates.values()) {
      const g = gate.filter((q) => atHeight(pos, { ...q, y: q.y1 - 1.9 }, 2.2)).sort((a, b) => dist(a, pos) - dist(b, pos))[0];
      const post = g ?? machine.find((q) => atHeight(pos, { ...q, y: q.y1 - 1.15 }, 2.2));
      if (post) return { post, gate: g };
    }
    return {};
  }

  /** Some words in the corner when somebody comes to a station, not for as long as he lives next to it. */
  greet(st, text) {
    if (this.met?.station !== st) this.met = { station: st, until: G.time + 14 };
    if (!text || G.time > this.met.until || G.ui?.helping && G.ui.helping !== this.met.said) return;
    this.met.said = text;
    G.ui?.help?.(text, 0.3);
  }

  /** Why there is no train, for somebody at a turnstile or on a platform who cannot ride whatever he presses. */
  refuse(p) {
    this.lead();
    this.out = null;
    if (Math.abs(p.vehicle?.speed ?? 0) > 2) return this.prompt();
    const near = this.rail.stationAt(p.pos) || this.gateNear(p.pos).post;
    this.prompt(near ? why({ vehicle: p.vehicle, stars: G.police?.level, mission: G.missions?.active, activity: true }) : '', true);
  }

  foot(p, dt) {
    const pos = p.pos;
    const rail = this.footRail(p, clock(G.sky), dt);
    if (rail?.now) { this.cool = 0.3; return rail.act(); }
    let act = rail?.act ?? null, text = rail?.text ?? '';
    let free = !!rail?.free;
    for (const r of this.road.live) {
      if (text || r.phase !== 'wait' || r.seatUntil || r.open < 0.62 || !atHeight(pos, this.road.roadDoor(r), r.kind === 'citybus' ? 5 : r.kind === 'taxi' ? 5.5 : 3.7)) continue;
      text = r.kind === 'citybus' ? `Board ${r.line.name} · ${tl(busFare(dates()))}` : r.kind === 'taxi' ? 'Take taxi' : `Board minibus · ${tl(minibusFare(dates()))}`;
      act = () => this.boardRoad(r);
    }
    this.visit(pos);
    // The one he called: where it stands, not an offer to call the next.
    const mine = this.calling;
    if (!text && mine && (mine.phase === 'pickup' || mine.phase === 'wait')) {
      const door = this.road.roadDoor(mine), left = dist(door, pos);
      if (left < 60) {
        text = mine.phase === 'wait' ? `Your ${mine.kind} waits · ${Math.max(1, Math.round(left))} m ${this.where(pos, door)}` : `Your ${mine.kind} is on its way`;
        free = true;
        act = null;
      }
    }
    if (!text && this.road.ranks.some((q) => atHeight(pos, q, 3.2))) {
      const hubs = this.hubs(pos);
      text = 'Call a taxi';
      act = () => (hubs.length ? this.fastTravel(pos, hubs) : this.hail(pos, 'taxi', true));
    }
    if (!text && rail?.hint) { text = rail.hint; free = true; }
    // Only for somebody who stands at the kerb and waits, not for everybody who walks along a street or up to a car.
    this.idle = (p.speed ?? 0) > 0.4 ? 0 : (this.idle ?? 0) + dt;
    if (!text && this.idle > 0.9 && !G.ui?.asking && !G.vehicles?.reach?.(pos.x, pos.z, pos.y, 2.6) && !G.shops?.hintId && !G.activities?.active && (!this.calling || this.calling.phase !== 'pickup' && this.calling.phase !== 'wait')) {
      const kerb = (this.kerb ??= { x: NaN, z: NaN });
      if (!(dist(kerb, pos) < 0.05)) this.kerb = { x: pos.x, z: pos.z, n: this.world.nearestRoad(pos.x, pos.z, mainRoad), sf: this.world.surface(pos.x, pos.z) };
      const { n, sf } = this.kerb;
      if (n && n.d > n.road.width / 2 - 0.4 && n.d < n.road.width / 2 + 6.5 && sf !== 0 && sf !== 4 && sf !== 10) {
        text = 'Wave for a minibus or taxi';
        act = () => this.modal(async (token) => {
          const i = await G.ui.choice('Hail a ride', ['Minibus', 'Taxi', 'Cancel'], { seconds: 7, signal: token.signal, none: 2 });
          if (!token.signal.aborted && i < 2) this.hail(p.pos, i ? 'taxi' : 'minibus');
        });
      }
    }
    this.prompt(text, free);
    if (act && hit('interact')) { G.input.eat?.('interact'); this.cool = 0.3; act(); }
  }

  /** A station or rank the player has stood at is a place to travel straight to from then on. */
  visit(pos) {
    const flags = G.state?.flags;
    if (!flags) return;
    const seen = flags.visitedHubs ??= [];
    for (const id of HUBS) {
      const at = this.places[id];
      if (at && dist(pos, at) < 24 && !seen.includes(id)) seen.push(id);
    }
  }

  hubs(pos) {
    return (G.state?.flags?.visitedHubs ?? []).map((id) => this.places[id]).filter((p) => p && dist(p, pos) > 150);
  }

  fastTravel(pos, hubs) {
    const cost = (p) => taxiFare(localTime(), dist(pos, p) * 1.35);
    this.modal(async (token) => {
      const i = await G.ui.choice('Taxi rank', ['Call a taxi', ...hubs.map((p) => `Straight to ${p.name} · ${tl(cost(p))}`), 'Cancel'], { signal: token.signal, seconds: 20, none: hubs.length + 1 });
      if (token.signal.aborted || !(i >= 0) || i > hubs.length) return;
      if (!i) return this.hail(pos, 'taxi', true);
      const to = hubs[i - 1], fare = cost(to);
      if (fare > (G.econ?.balance ?? 0)) return this.showNotice(`That would be ${tl(fare)}. You don’t have enough.`, 'Taxi');
      token.black = true;
      await G.ui.fade?.(true, 0.55, { signal: token.signal });
      if (token.signal.aborted || G.police?.level || G.missions?.active) return;
      G.econ.spend(fare, 'Taxi fare');
      G.sky?.pass?.(dist(pos, to) * 1.35 / 680);
      relocate(G.player, to);
      G.cam?.snap?.();
    });
  }

  /** The one that was called is not needed any more. */
  dismiss() {
    const rec = this.calling;
    this.calling = null;
    if (rec && !rec.car.gone && ['pickup', 'wait'].includes(rec.phase)) this.road.drive(rec, { roam: true }, 'roam');
  }

  hail(pos, kind, rank = false, wish = null) {
    if (G.missions?.active || G.police?.level) return this.showNotice(G.police?.level ? 'No driver will stop for you while the police are after you.' : 'Not now. Finish what you are doing first.', 'Taxi');
    const old = this.calling;
    if (old && !old.car.gone && ['pickup', 'wait'].includes(old.phase)) {
      if (!rank && old.kind === kind) return this.showNotice('It is already on its way. Wait at the kerb.', kind === 'taxi' ? 'Taxi' : 'Minibus');
      this.dismiss();
    }
    const rec = this.road.call(pos, kind, rank);
    this.calling = rec;
    if (rec) {
      rec.wish = wish;
      if (!rank) G.player?.play?.('wave');
      this.showNotice('Your ride is pulling up. Wait at the kerb.', kind === 'taxi' ? 'Taxi' : 'Minibus');
    } else this.showNotice('None free on this stretch. Try again shortly or use the taxi rank.');
  }

  update(dt) {
    if (!G.sky || !G.camera) return;
    const p = G.player;
    const focus = G.lookMode && !this.ride ? G.camera.position : p?.pos;
    if (!focus) return;
    const now = clock(G.sky);
    this.rail.update(now, focus, this.ride?.trip, dt);
    this.road.update(dt, focus, this.ride);
    if (this.sub && ((this.sub.until -= dt) <= 0 || G.settings?.subtitles === false)) { this.sub.layer.remove(); this.sub = null; }
    if (!p) return;
    if (this.ride) {
      const r = this.ride;
      if (p !== r.player || p.health <= 0 || p.vehicle) return this.end(null);
      if (G.missions?.active) return this.interrupt('missionStart');
      if (G.input?.hit?.('cancel') && this.busy && !this.busy.black) this.cancelChoice();
      if (r.kind === 'rail') this.rideRail(r, now, dt);
      else this.rideRoad(r);
      this.camera(dt);
      return;
    }
    if (this.calling?.car.gone || this.calling?.phase === 'roam') this.calling = null;
    if (this.busy && hit('cancel') && !this.busy.black) this.cancelChoice();
    if ((this.cool -= dt) > 0 || this.busy) return;
    if (p.health <= 0 || G.paused || G.phone?.shown || G.mode !== 'play') { this.lead(); return this.prompt(); }
    if (p.vehicle || G.missions?.active || G.activities?.active && G.activities.active.id !== 'railrun' || G.police?.level) return this.refuse(p);
    this.foot(p, dt);
  }

  /** From behind, from the seat, as in a film. */
  turnView(r) {
    [r.inside, r.film] = r.film ? [false, false] : r.inside ? [false, true] : [true, false];
    G.cam.film.stop();
    r.look = null;
  }
  /** The film camera on the way of a train, a bus or a taxi; false where there is no room for it, in a tunnel say. */
  filmed(r, dt, pose, car) {
    const o = (r.shown ??= { key: r, pos: new THREE.Vector3() });
    if (car) Object.assign(o, { car, heading: car.heading, vx: car.vx, vz: car.vz, height: car.height, length: car.length, width: car.width });
    else {
      const { track } = r.trip.line, s = (runAt(r.trip.line, clock(G.sky) - r.trip.start)?.s ?? 0) - r.index * GAP;
      const v = dt > 0 && o.s !== undefined ? clamp((s - o.s) / dt, 0, 30) : 0;
      o.v = o.v === undefined ? v : o.v + (v - o.v) * Math.min(1, dt * 6);
      Object.assign(o, {
        s, rail: true, heading: pose.heading, vx: Math.sin(pose.heading) * o.v, vz: Math.cos(pose.heading) * o.v, height: 3.4, length: CAR, width: 2.65,
        ahead: (d) => { const q = halfPose(this.world, track, s + d); return { x: q.x, z: q.z, tx: Math.sin(q.heading), tz: Math.cos(q.heading) }; },
      });
    }
    o.pos.set(pose.x, pose.y, pose.z);
    // In the cutting under the streets there is only the usual place.
    if (!car && this.world.terrain(pose.x, pose.z) > pose.y + 4) return (G.cam.film.on = false);
    return G.cam.film.update(dt, o);
  }

  camera(dt = 0) {
    const r = this.ride, c = G.camera;
    if (!r || G.lookMode || G.missions?.active || !c) return;
    if (r.player === G.player) r.player.invisible = !!r.inside;
    const car = r.rec?.car;
    const pose = r.pose ?? (car && { ...car.pos, heading: car.heading });
    if (!pose) return;
    if (r.film && this.filmed(r, dt, pose, car)) return;
    let from, to;
    if (r.kind === 'rail') {
      from = r.inside ? offset(pose, 0.56, 2.2, 4.8) : offset(pose, -5.5, 4.15, -7.2);
      to = r.inside ? offset(pose, 3.6, 2.1, 8.6) : offset(pose, 0, 2.3, 8.5);
    } else {
      from = r.inside ? offset(pose, -0.42, r.kind === 'taxi' ? 1.17 : 1.65, -0.82) : offset(pose, -3, 3.25, -car.length * 0.75 - 2.2);
      to = r.inside ? offset(pose, -3, r.kind === 'taxi' ? 1.16 : 1.6, 3) : offset(pose, 0, 1.05, 3);
    }
    const dy = Math.max(0, this.world.height(from.x, from.z, from.y) + 0.28 - from.y);
    from.y += dy;
    if (!r.inside) {
      const dx = from.x - to.x, dz = from.z - to.z, v = from.y - to.y;
      const length = Math.hypot(dx, dz) || 1;
      const room = this.world.solid.ray(to.x, to.y, to.z, dx / length, dz / length, length, v / length);
      const t = clamp((room - 0.24) / length, 0.18, 1);
      from = { x: to.x + dx * t, y: to.y + v * t, z: to.z + dz * t };
    }
    const e = r.look;
    if (e && Math.hypot(e.at.x - from.x, e.at.z - from.z) < 16 && (e.t += dt / 1.1) < 1) {
      const k = e.t * e.t * (3 - 2 * e.t);
      for (const q of ['x', 'y', 'z']) { from[q] = e.at[q] + (from[q] - e.at[q]) * k; to[q] = e.to[q] + (to[q] - e.to[q]) * k; }
    }
    c.position.set(from.x, from.y, from.z);
    c.lookAt(to.x, to.y, to.z);
  }
}
