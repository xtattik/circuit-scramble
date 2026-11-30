// Shared by the tests. PORTS says where a wire meets each kind of part
// (offsets from the part's position, y upwards).
const GATE_TYPES = ['and', 'or', 'xor', 'nand', 'nor', 'xnor'];
const LEFT = [-0.5, -0.2];
const RIGHT = [0.5, -0.2];

const PORTS = {
  mux: { in: [[LEFT], [RIGHT], [[-0.6, 0], [0.6, 0]]], out: [[[0, 0.2]]] },
  not: { in: [[[0, -0.1]]], out: [[[0, 0.1]]] },
  switch: { in: [[[0, -0.2]]], out: [[[-0.5, 0.25]], [[0.5, 0.25]]] },
  input: { in: [], out: [[[0, 0.2]]] },
};
for (const type of GATE_TYPES) PORTS[type] = { in: [[LEFT, RIGHT], [LEFT, RIGHT]], out: [[[0, 0.2]]] };

function distanceToSegment(p, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lengthSquared = dx * dx + dy * dy;
  const u = lengthSquared
    ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lengthSquared))
    : 0;
  return Math.hypot(p[0] - a[0] - u * dx, p[1] - a[1] - u * dy);
}

function distanceToWire(point, wire) {
  let best = Infinity;
  for (const path of wire) {
    for (let i = 1; i < path.length; i++) {
      best = Math.min(best, distanceToSegment(point, path[i - 1], path[i]));
    }
  }
  return best;
}

module.exports = { GATE_TYPES, PORTS, distanceToWire };
