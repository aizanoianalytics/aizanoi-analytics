/**
 * Which button lies to the left, right, above or below: for sticks, crosses and arrow keys. Boxes are { x0, y0, x1, y1 }.
 * Of those on that side the nearest row wins, and in it whichever lies most in line. `far(i)` puts one off, in pixels.
 */
export function nextBox(from, boxes, dir, far = () => 0) {
  const flat = dir === 'left' || dir === 'right';
  const back = dir === 'left' || dir === 'up';
  const [a0, a1, b0, b1] = flat ? ['x0', 'x1', 'y0', 'y1'] : ['y0', 'y1', 'x0', 'x1'];
  const mid = (b, p, q) => (b[p] + b[q]) / 2;
  let best = -1, least = Infinity;
  boxes.forEach((b, i) => {
    if (b === from) return;
    const go = (mid(b, a0, a1) - mid(from, a0, a1)) * (back ? -1 : 1);
    if (go < 2) return;
    const gap = Math.max(0, back ? from[a0] - b[a1] : b[a0] - from[a1]);
    const side = Math.max(0, b[b0] - from[b1], from[b0] - b[b1]);
    if (flat && side > 2) return; // sideways only within a row
    if (!gap && go < Math.min(b[a1] - b[a0], from[a1] - from[a0]) / 2) return;
    const cost = gap * 4 + side + Math.abs(mid(b, b0, b1) - mid(from, b0, b1)) * 0.25 + far(i);
    if (cost < least) [best, least] = [i, cost];
  });
  return best;
}
