export const ZERO = Object.freeze([0, 0, 0]);
export const IDENTITY = Object.freeze([0, 0, 0, 1]);

export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
export const add = (a, b) => a.map((value, i) => value + b[i]);
export const sub = (a, b) => a.map((value, i) => value - b[i]);
export const scale = (vector, amount) => vector.map(value => value * amount);
export const dot = (a, b) => a.reduce((total, value, i) => total + value * b[i], 0);
export const normalize = vector => scale(vector, 1 / Math.hypot(...vector));
export const vector = ([x, y, z]) => ({x, y, z});
export const rotation = ([x, y, z, w]) => ({x, y, z, w});
export const vectorArray = ({x, y, z}) => [x, y, z];
export const rotationArray = ({x, y, z, w}) => [x, y, z, w];
export const inverseRotation = ([x, y, z, w]) => [-x, -y, -z, w];

function cross([ax, ay, az], [bx, by, bz]) {
  return [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
}

export function rotate(q, value) {
  const imaginary = q.slice(0, 3);
  const twiceCross = scale(cross(imaginary, value), 2);
  return add(add(value, scale(twiceCross, q[3])), cross(imaginary, twiceCross));
}

export function multiplyRotation([ax, ay, az, aw], [bx, by, bz, bw]) {
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}

export function jointFrame(axis) {
  const [x, y, z] = axis;
  // Rotation taking the joint's x axis into the parent body's local axis.
  return x < -1 + 1e-12 ? [0, 1, 0, 0] : normalize([0, -z, y, 1 + x]);
}

export function wrapAngle(value) {
  const turn = 2 * Math.PI;
  return value - turn * Math.floor((value + Math.PI) / turn);
}

export function localTwist(parent, child, restRotation, axis) {
  const relative = multiplyRotation(inverseRotation(parent), child);
  const delta = multiplyRotation(relative, inverseRotation(restRotation));
  return wrapAngle(2 * Math.atan2(dot(delta.slice(0, 3), axis), delta[3]));
}
