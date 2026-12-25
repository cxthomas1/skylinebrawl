/**
 * One person at the controls: whatever they pick up plays. A press on another device takes over at once, and the two halves of a
 * keyboard work as one, so nobody has to know which half the menu gave them.
 */
import type { DeviceId, Devices } from '../app-types';
import type { InputFrame } from '../sim/types';

/** Ticks one half of the keyboard rests before prompts change over to the other: someone using both must not make them flicker. */
const REST = 90;
const far = (x: number, y: number) => Math.hypot(x, y) > 0.6; // a worn stick that drifts is not a person
const busy = (f: InputFrame) => f.buttons !== 0 || far(f.x, f.y) || far(f.cx, f.cy);
const isKey = (d: DeviceId) => d === 'kb1' || d === 'kb2';

export function createSolo(devices: Pick<Devices, 'read' | 'connected'>) {
  let was: Record<string, boolean> = {}, rest = REST;
  return {
    /** A new match. Whatever is held right now has to be let go before it can take over. */
    reset(): void { was = {}; for (const d of devices.connected()) was[d] = true; rest = REST; },
    /** Reads everything once per tick. Returns the input and the device it should count as from now on. */
    read(now: DeviceId): { device: DeviceId; input: InputFrame } {
      const all = new Map<DeviceId, InputFrame>([[now, devices.read(now)]]);
      for (const d of devices.connected()) if (!all.has(d)) all.set(d, devices.read(d));
      rest = busy(all.get(now)!) ? 0 : rest + 1;
      let device = now;
      for (const [d, f] of all) {
        const on = busy(f), fresh = on && !was[d]; was[d] = on;
        if (d !== now && fresh && (!(isKey(d) && isKey(now)) || rest >= REST)) device = d;
      }
      if (device !== now) rest = 0;
      const f = all.get(device)!, o = isKey(device) ? all.get(device === 'kb1' ? 'kb2' : 'kb1') : undefined;
      if (!o) return { device, input: f };
      const pick = (a: number, b: number) => (Math.abs(b) > Math.abs(a) ? b : a);
      return { device, input: { x: pick(f.x, o.x), y: pick(f.y, o.y), cx: pick(f.cx, o.cx), cy: pick(f.cy, o.cy), buttons: f.buttons | o.buttons } };
    },
  };
}
