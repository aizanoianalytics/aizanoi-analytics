/** How much everybody can take. Health stays a hundred everywhere, in saves too; a blow simply counts for less. */
export const PLAYER = 1.6;
export const PEOPLE = 1.35;
/** Every car, and once more the one the player sits in. */
export const CARS = 1.9;
export const OWN = 1.35;
/** A bump at the wheel: up to this many m/s it is only paint, and what is beyond counts for this much. */
export const SCRAPE = 2.6;
export const OWN_HIT = 0.3;
/** Seconds a burning car leaves to get out. */
export const BURN = [12, 16];

export const taken = (amount, toughness) => amount / toughness;
