import { describe, expect, it } from "vitest";
import { clickPointer, glidePointerTo, glideScreenPoints, type PointerCtl } from "../../selfhost/src/record-pointer.ts";

describe("viewport-local pointer input", () => {
  const capture = () => {
    const events: unknown[] = [];
    const ctl: PointerCtl = { last:{x:0,y:0}, move:async(x,y)=>{events.push([x,y]);}, click:async()=>{events.push("click");}, sleep:async ms=>{events.push(ms);} };
    return {ctl,events};
  };
  it("glides through interpolated points and reaches its target", async () => {
    const {ctl,events} = capture();
    await glidePointerTo(ctl,160,80);
    expect(events.filter(Array.isArray)).toEqual(glideScreenPoints({x:0,y:0},{x:160,y:80}).map(p=>[p.x,p.y]));
    expect(ctl.last).toEqual({x:160,y:80});
  });
  it("pauses before clicking and rejects a target still outside the viewport", async () => {
    const {ctl,events} = capture();
    await clickPointer(ctl,160,80,{width:1280,height:800});
    expect(events.slice(-3)).toEqual([550,"click",150]);
    events.length=0;
    await expect(clickPointer(ctl,20,900,{width:1280,height:800})).rejects.toThrow(/outside viewport/);
    expect(events).toEqual([]);
  });
});
