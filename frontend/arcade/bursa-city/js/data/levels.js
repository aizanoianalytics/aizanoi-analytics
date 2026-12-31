/**
 * Storeys of houses as mapped: number of the building in buildings.json -> floors. Taken from the Overture Maps buildings
 * (release 2026-12-16, © OpenStreetMap contributors, Overture Maps Foundation, ODbL 1.0), only where footprint area (5 %)
 * and centre (1.2 m) are the same as ours, no shop lies in it, and the map has more floors than we had guessed.
 */
export const LEVELS = {
  600: 7, 601: 7, 602: 7, 731: 6, 769: 6, 2954: 7, 2955: 6, 2956: 6, 3028: 6, 3029: 6, 3030: 6, 3031: 6, 3032: 6, 3208: 6,
  3614: 13, 3615: 13, 3618: 13, 3628: 8, 3629: 8, 3630: 8, 4279: 13, 4281: 13, 4835: 15, 4836: 15, 4837: 15, 4839: 15, 4841: 15,
  5368: 10, 5402: 9, 5416: 9, 5426: 8, 5427: 8, 5428: 8, 5538: 6, 5539: 6, 5540: 6, 5541: 6, 5544: 6, 5547: 6, 5559: 6, 5561: 6,
  5564: 6, 5565: 6, 5604: 6, 6706: 9, 6707: 9,
};
