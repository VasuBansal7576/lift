export type Point = { x: number; y: number };
export type PointerCtl = {
  move: (x: number, y: number) => Promise<void>;
  click: () => Promise<void>;
  sleep: (ms: number) => Promise<void>;
  last: Point;
};

/** Smooth viewport-local movement, independent of desktop OS or other browsers. */
export function glideScreenPoints(from: Point, to: Point, minFrames = 10): Point[] {
  const frames = Math.max(minFrames, Math.min(16, Math.round(Math.hypot(to.x-from.x, to.y-from.y)/80) || minFrames));
  return Array.from({length: frames}, (_, i) => {
    const t = (i+1)/frames;
    const eased = t < .5 ? 2*t*t : 1-2*(1-t)**2;
    return { x: Math.round(from.x+(to.x-from.x)*eased), y: Math.round(from.y+(to.y-from.y)*eased) };
  });
}

export async function glidePointerTo(ctl: PointerCtl, x: number, y: number): Promise<void> {
  for (const point of glideScreenPoints(ctl.last, {x,y})) {
    await ctl.move(point.x, point.y);
    ctl.last = point;
    await ctl.sleep(84);
  }
}

export async function clickPointer(ctl: PointerCtl, x: number, y: number, viewport: {width:number; height:number}): Promise<void> {
  if (x < 0 || y < 0 || x >= viewport.width || y >= viewport.height) throw new Error("target outside viewport after scroll");
  await glidePointerTo(ctl, x, y);
  await ctl.sleep(550);
  await ctl.click();
  await ctl.sleep(150);
}

export function experimentOpenTarget(experimentId: number, listed: Array<{id:number;name?:string}>) {
  return { href: `/experiments/${experimentId}`, name: listed.find(row => row.id === experimentId)?.name ?? "" };
}
