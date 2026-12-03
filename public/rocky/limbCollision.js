/**
 * 3D Capsule-to-Capsule & Carapace Collision Resolver for Rocky's 5 Limbs.
 *
 * Pure vector math (no Three.js dependency) so it runs both in the browser
 * animation loop and directly in Node unit tests.
 *
 * Each limb has 2 physical stone capsules:
 *  - Upper segment: shoulder -> elbow (radius R_UPPER)
 *  - Lower segment: elbow -> tip      (radius R_LOWER)
 * Plus Rocky's central carapace sphere (center = bodyCenter, radius = R_BODY).
 */

export const R_UPPER = 0.165;
export const R_LOWER = 0.155;
export const R_BODY = 0.62;
export const COLLISION_MARGIN = 0.04;

function sub(a, b) {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function addScaled(a, b, s) {
  return { x: a.x + b.x * s, y: a.y + b.y * s, z: a.z + b.z * s };
}

function dot(a, b) {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function lenSq(v) {
  return v.x * v.x + v.y * v.y + v.z * v.z;
}

function len(v) {
  return Math.sqrt(lenSq(v));
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function normalize(v, fallback = { x: 0, y: 1, z: 0 }) {
  const l = len(v);
  if (l < 1e-6) return { ...fallback };
  return { x: v.x / l, y: v.y / l, z: v.z / l };
}

/**
 * Pure analytical 2-bone IK solver matching rockyMesh.js's solveLimbIK.
 */
export function solveElbowPure(shoulder, target, L1, L2, poleDir) {
  const toTarget = sub(target, shoulder);
  const rawDist = len(toTarget);
  const minDist = Math.abs(L1 - L2) + 0.08;
  const maxDist = L1 + L2 - 0.015;
  const dist = clamp(rawDist, minDist, maxDist);

  const dir = rawDist > 1e-5
    ? { x: toTarget.x / rawDist, y: toTarget.y / rawDist, z: toTarget.z / rawDist }
    : { x: 0, y: -1, z: 0 };

  const cosAngle = clamp((L1 * L1 + dist * dist - L2 * L2) / (2 * L1 * dist), -1, 1);
  const along = L1 * cosAngle;
  const perp = Math.sqrt(Math.max(0, L1 * L1 - along * along));

  const pDot = dot(poleDir, dir);
  const bend = normalize(
    {
      x: poleDir.x - dir.x * pDot,
      y: poleDir.y - dir.y * pDot,
      z: poleDir.z - dir.z * pDot,
    },
    { x: 0, y: 1, z: 0 }
  );

  return {
    x: shoulder.x + dir.x * along + bend.x * perp,
    y: shoulder.y + dir.y * along + bend.y * perp,
    z: shoulder.z + dir.z * along + bend.z * perp,
  };
}

/**
 * Exact closest points between two 3D line segments P1-Q1 and P2-Q2
 * (Ericson, Real-Time Collision Detection §5.1.9).
 * Returns { p1, p2, s, t, dist }.
 */
export function closestPointsBetweenSegments(p1, q1, p2, q2) {
  const d1 = sub(q1, p1);
  const d2 = sub(q2, p2);
  const r = sub(p1, p2);
  const a = dot(d1, d1);
  const e = dot(d2, d2);
  const f = dot(d2, r);

  let s = 0;
  let t = 0;

  if (a <= 1e-8 && e <= 1e-8) {
    return { p1: { ...p1 }, p2: { ...p2 }, s: 0, t: 0, dist: len(sub(p1, p2)) };
  }
  if (a <= 1e-8) {
    s = 0;
    t = clamp(f / e, 0, 1);
  } else {
    const c = dot(d1, r);
    if (e <= 1e-8) {
      t = 0;
      s = clamp(-c / a, 0, 1);
    } else {
      const b = dot(d1, d2);
      const denom = a * e - b * b;
      if (denom !== 0) {
        s = clamp((b * f - c * e) / denom, 0, 1);
      } else {
        s = 0;
      }
      t = (b * s + f) / e;
      if (t < 0) {
        t = 0;
        s = clamp(-c / a, 0, 1);
      } else if (t > 1) {
        t = 1;
        s = clamp((b - c) / a, 0, 1);
      }
    }
  }

  const c1 = addScaled(p1, d1, s);
  const c2 = addScaled(p2, d2, t);
  return { p1: c1, p2: c2, s, t, dist: len(sub(c1, c2)) };
}

/**
 * Closest point on segment A-B to point P.
 */
export function closestPointOnSegment(a, b, p) {
  const ab = sub(b, a);
  const abLenSq = dot(ab, ab);
  const t = abLenSq > 1e-8 ? clamp(dot(sub(p, a), ab) / abLenSq, 0, 1) : 0;
  const closest = addScaled(a, ab, t);
  return { point: closest, t, dist: len(sub(p, closest)) };
}

/**
 * Compute minimum clearance across all 4 capsule pairs between two limbs.
 * Positive = separated, negative = penetrating.
 */
export function measureLimbPairClearance(limbA, limbB) {
  const segsA = [
    { a: limbA.shoulder, b: limbA.elbow, r: R_UPPER },
    { a: limbA.elbow, b: limbA.target, r: R_LOWER },
  ];
  const segsB = [
    { a: limbB.shoulder, b: limbB.elbow, r: R_UPPER },
    { a: limbB.elbow, b: limbB.target, r: R_LOWER },
  ];
  let minClearance = Infinity;
  for (const sA of segsA) {
    for (const sB of segsB) {
      const cp = closestPointsBetweenSegments(sA.a, sA.b, sB.a, sB.b);
      const clearance = cp.dist - (sA.r + sB.r);
      if (clearance < minClearance) minClearance = clearance;
    }
  }
  return minClearance;
}

/**
 * Resolve all limb-vs-limb and limb-vs-carapace collisions iteratively.
 *
 * @param {Array<{
 *   id: number,
 *   shoulder: {x:number,y:number,z:number},
 *   target: {x:number,y:number,z:number},
 *   pole: {x:number,y:number,z:number},
 *   radialDir: {x:number,y:number,z:number},
 *   locked: boolean, // true when firmly grounded on floor
 * }>} limbs
 * @param {{x:number,y:number,z:number}} bodyCenter
 * @param {number} L1 Upper bone length
 * @param {number} L2 Lower bone length
 * @param {number} [iterations=6]
 */
export function resolveLimbCollisions(limbs, bodyCenter, L1, L2, iterations = 6) {
  const minReach = Math.abs(L1 - L2) + 0.18;
  const maxReach = L1 + L2 - 0.03;

  // Working copies of targets & poles
  const targets = limbs.map((l) => ({ ...l.target }));
  const poles = limbs.map((l) => ({ ...l.pole }));
  const elbows = limbs.map((l, i) => solveElbowPure(l.shoulder, targets[i], L1, L2, poles[i]));

  function clampUnlockedTarget(i) {
    const l = limbs[i];
    if (l.locked) return;
    const t = targets[i];
    if (t.y < 0.06) t.y = 0.06;
    const toT = sub(t, l.shoulder);
    const d = len(toT);
    if (d > maxReach) {
      const s = maxReach / d;
      t.x = l.shoulder.x + toT.x * s;
      t.y = l.shoulder.y + toT.y * s;
      t.z = l.shoulder.z + toT.z * s;
    } else if (d < minReach && d > 1e-5) {
      const s = minReach / d;
      t.x = l.shoulder.x + toT.x * s;
      t.y = l.shoulder.y + toT.y * s;
      t.z = l.shoulder.z + toT.z * s;
    }
  }

  for (let iter = 0; iter < iterations; iter++) {
    // 1. Re-solve all elbows for current targets
    for (let i = 0; i < limbs.length; i++) {
      elbows[i] = solveElbowPure(limbs[i].shoulder, targets[i], L1, L2, poles[i]);
    }

    // 2. Limb-vs-Carapace sphere repulsion (prevents reaching through torso)
    for (let i = 0; i < limbs.length; i++) {
      if (limbs[i].locked) continue;
      const cp = closestPointOnSegment(elbows[i], targets[i], bodyCenter);
      const minBodyDist = R_BODY + R_LOWER + COLLISION_MARGIN;
      if (cp.dist < minBodyDist) {
        const normal = normalize(sub(cp.point, bodyCenter), limbs[i].radialDir);
        const push = minBodyDist - cp.dist;
        targets[i].x += normal.x * push;
        targets[i].y += normal.y * push;
        targets[i].z += normal.z * push;
        clampUnlockedTarget(i);
        elbows[i] = solveElbowPure(limbs[i].shoulder, targets[i], L1, L2, poles[i]);
      }
    }

    // 3. Pairwise Limb-vs-Limb capsule repulsion
    for (let i = 0; i < limbs.length; i++) {
      for (let j = i + 1; j < limbs.length; j++) {
        if (limbs[i].locked && limbs[j].locked) continue;

        const segsI = [
          { a: limbs[i].shoulder, b: elbows[i], r: R_UPPER, isUpper: true },
          { a: elbows[i], b: targets[i], r: R_LOWER, isUpper: false },
        ];
        const segsJ = [
          { a: limbs[j].shoulder, b: elbows[j], r: R_UPPER, isUpper: true },
          { a: elbows[j], b: targets[j], r: R_LOWER, isUpper: false },
        ];

        for (const sI of segsI) {
          for (const sJ of segsJ) {
            const cp = closestPointsBetweenSegments(sI.a, sI.b, sJ.a, sJ.b);
            const minSep = sI.r + sJ.r + COLLISION_MARGIN;
            if (cp.dist >= minSep) continue;

            const overlap = minSep - cp.dist;
            // Fallback normal pushes each limb back toward its own radial side
            const fallbackDir = normalize(sub(limbs[i].radialDir, limbs[j].radialDir), {
              x: 0,
              y: 1,
              z: 0,
            });
            const normal = normalize(sub(cp.p1, cp.p2), fallbackDir);

            // Split displacement: locked (grounded) limbs never move
            let wI = 0.5;
            let wJ = 0.5;
            if (limbs[i].locked) {
              wI = 0;
              wJ = 1;
            } else if (limbs[j].locked) {
              wI = 1;
              wJ = 0;
            }

            // Slight extra gain (1.12) speeds convergence across IK coupling
            const gain = 1.12;
            if (wI > 0) {
              const pI = overlap * wI * gain;
              targets[i].x += normal.x * pI;
              targets[i].y += normal.y * pI;
              targets[i].z += normal.z * pI;
              if (sI.isUpper) {
                poles[i].x += normal.x * pI * 0.85;
                poles[i].y += normal.y * pI * 0.85;
                poles[i].z += normal.z * pI * 0.85;
              }
              clampUnlockedTarget(i);
            }
            if (wJ > 0) {
              const pJ = overlap * wJ * gain;
              targets[j].x -= normal.x * pJ;
              targets[j].y -= normal.y * pJ;
              targets[j].z -= normal.z * pJ;
              if (sJ.isUpper) {
                poles[j].x -= normal.x * pJ * 0.85;
                poles[j].y -= normal.y * pJ * 0.85;
                poles[j].z -= normal.z * pJ * 0.85;
              }
              clampUnlockedTarget(j);
            }
          }
        }
      }
    }
  }

  // Final elbow solve
  for (let i = 0; i < limbs.length; i++) {
    elbows[i] = solveElbowPure(limbs[i].shoulder, targets[i], L1, L2, poles[i]);
  }

  return limbs.map((l, i) => ({
    id: l.id,
    target: targets[i],
    pole: poles[i],
    elbow: elbows[i],
  }));
}
