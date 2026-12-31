/**
 * The game asks for distances tens of thousands of times a second. The browser's own `Math.hypot` guards against numbers no
 * street has and leaves garbage behind at every call; for up to four numbers the plain root does. Called when the city stands:
 * the two differ in the last digit, and where a bollard finds its place hangs on that.
 */
export function quicken() {
  const exact = Math.hypot;
  Math.hypot = function hypot(a = 0, b = 0, c = 0, d = 0) {
    if (arguments.length > 4) return exact.apply(Math, arguments);
    return Math.sqrt(a * a + b * b + c * c + d * d);
  };
}
