/** Landmark geometry: mosques, BursaRay stations, footbridges, canopies, fuel, power line, pitches, playgrounds, sites, the centre, clinic, market, stadium, the east, theme park. */
import * as THREE from '../vendor/three.module.min.js';
import { seeded } from '../core/g.js';
import { makeMats } from './landmarks/kit.js';
import { buildMosques } from './landmarks/mosques.js';
import { buildRail } from './landmarks/rail.js';
import { buildCanopies } from './landmarks/canopy.js';
import { buildPower } from './landmarks/power.js';
import { buildPitches } from './landmarks/pitch.js';
import { buildPlaygrounds } from './landmarks/play.js';
import { buildSites } from './landmarks/sites.js';
import { buildThemePark } from './landmarks/park.js';
import { buildCentre } from './landmarks/centre.js';
import { buildClinic } from './landmarks/clinic.js';
import { buildFuel } from './landmarks/fuel.js';
import { buildStadium } from './landmarks/stadium.js';
import { buildEast, updateEast } from './landmarks/east.js';
import { buildStreams } from './landmarks/streams.js';
import { buildWest } from './landmarks/west.js';
import { buildVillage } from './landmarks/village.js';

let wheel = null;
let carousel = null;

export async function buildLandmarks(world) {
  const mats = makeMats();
  world.floors ??= [];
  const group = new THREE.Group();
  group.name = 'landmarks';
  const rng = seeded(2014);
  buildMosques(world, mats, group, rng);
  buildRail(world, mats, group, rng);
  buildCanopies(world, mats, group);
  buildPower(world, mats, group);
  buildPitches(world, mats, group, rng);
  buildPlaygrounds(world, mats, group, rng);
  buildSites(world, mats, group, rng);
  buildThemePark(world, mats, group);
  buildCentre(world, mats, group, rng);
  buildClinic(world, mats, group);
  buildFuel(world, mats, group, rng);
  buildStadium(world, mats, group, rng);
  buildEast(world, mats, group, rng);
  buildStreams(world, mats, group, rng);
  buildWest(world, mats, group, rng);
  buildVillage(world, mats, group, rng);
  wheel = world.wheel ?? null;
  carousel = world.carousel ?? null;
  return group;
}

export function updateLandmarks(dt) {
  updateEast();
  if (wheel) {
    wheel.rotation.z += dt * 0.16;
    for (const g of wheel.userData.gondolas ?? []) g.rotation.z = -wheel.rotation.z;
  }
  if (carousel) carousel.rotation.y += dt * 0.52;
}
