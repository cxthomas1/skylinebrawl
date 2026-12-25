import { expect, it } from 'vitest';
import { createCpu } from '../src/ai/cpu';
import { createCamera } from '../src/render/camera';
import { FIGHTER_IDS } from '../src/sim/types';
import { createWorld, step } from '../src/sim/world';

// A 667x375 phone: the stick rests at (104, 283) and a thumb covers about 66 px around it.
it('keeps a recovering fighter out from under the left thumb', () => {
  let off = 0, covered = 0;
  for (let s = 0; s < 48; s++) {
    const ps = [0, 1].map((i) => ({ char: FIGHTER_IDS[(s + i) % 4], cpu: i ? 5 : 0 }));
    const w = createWorld(ps, { stocks: 3, time: 90, training: false } as never, 100 + s, 'cornice'), cpus = ps.map((p, i) => createCpu(5, s * 9 + i, p.char));
    const c = createCamera(), pos = new Float32Array(16); c.resize(667, 375, 1, true, true); c.reset(w);
    for (let t = 0; t < 5400 && w.phase !== 'end'; t++) {
      step(w, w.fighters.map((_, i) => cpus[i].think(w, i)));
      for (const f of w.fighters) { pos[f.id * 2] = f.x; pos[f.id * 2 + 1] = f.y; }
      c.update(w, pos, 1); const f = w.fighters[0];
      if (w.phase !== 'fight' || f.state === 'dead' || f.x >= w.stage.main.x1) continue;
      off++; if (Math.hypot(c.toX(f.x) - c.sx - 104, c.toY(f.y - 60) - c.sy - 283) < 66) covered++;
    }
  }
  expect(off).toBeGreaterThan(1000);
  expect(covered / off).toBeLessThan(0.03);
}, 120000);
