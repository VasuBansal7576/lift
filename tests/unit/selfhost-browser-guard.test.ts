import { expect, it } from "vitest";
import { Window } from "happy-dom";
import { assertProofPageSafe } from "../../selfhost/src/browser-capture.ts";
it("the actual browser expression rejects a hidden form credential and open-shadow attributes", async () => {
  const window=new Window({url:"http://127.0.0.1/"});
  const page={evaluate:async (source:unknown)=>window.eval(String(source)),url:()=>window.location.href};
  window.document.body.innerHTML='<input type="hidden" value="ser.x">';
  await expect(assertProofPageSafe(page as never)).rejects.toThrow(/server-style/);
  window.document.body.replaceChildren();
  const host=window.document.createElement("div");window.document.body.appendChild(host);
  host.attachShadow({mode:"open"}).innerHTML='<span data-private="private-value-9876"></span>';
  await expect(assertProofPageSafe(page as never,["private-value-9876"])).rejects.toThrow(/private credential/);
});
