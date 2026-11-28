import { createServer } from "node:http";
/** A local site with two real deploys; no fixture branches in any repair or score implementation. */
export function sampleSite(port = 4201) {
  let deploy = 1;
  const site = createServer((req, res) => {
    if (req.url === "/robots.txt") {
      res.end("User-agent: *\nAllow: /\n");
      return;
    }
    if (req.url === "/deploy" && req.method === "POST") {
      deploy = 2;
      res.end("Deployed revision 2");
      return;
    }
    const broken = deploy === 2;
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.end(
      `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Meadow Supplies · demo shop</title><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{font:18px/1.6 system-ui;margin:auto;max-width:800px;padding:36px;background:white;color:#172638}button,input{font:inherit;min-height:44px;padding:10px;border:2px solid #244c62;border-radius:7px}button{background:#244c62;color:white}button:focus-visible,input:focus-visible{outline:3px solid #a04a00;outline-offset:3px}.price{color:${broken ? "#bbbbbb" : "#244c62"};background:#ffffff}label,span{display:block;margin-top:20px}</style></head><body><header><p>MEADOW SUPPLIES · SYNTHETIC LOCAL SHOP</p></header><main><h1>Canvas day bag</h1><p>Simple, durable everyday carry.</p><p class="price" id="price">Price: ₹800 · no real purchase</p><p>Deploy revision ${deploy}</p><form onsubmit="event.preventDefault();document.getElementById('outcome').textContent='Order received. Demo only; no payment taken.'"><${broken ? "span" : 'label for="email"'}>Email address</${broken ? "span" : "label"}><input id="email" type="email" name="email" required><p><button type="submit">Confirm demo order</button></p></form><p role="status" id="outcome"></p>${broken ? '<a href="/support">Contact support</a>' : '<a id="delivery" href="/delivery" style="display:inline-block;width:44px;height:44px;border:2px solid #244c62"><svg aria-hidden="true" width="24" height="24"><path d="M2 12h20M14 4l8 8-8 8" stroke="currentColor" fill="none"/></svg></a>'}<p id="ship" title="Shipping information">Standard delivery takes three days. You can read all details before you buy.</p></main><footer><p>Local test fixture. No payment or email is sent.</p></footer></body></html>`,
    );
  });
  return {
    site,
    deploy: () => {
      deploy = 2;
    },
    start: () =>
      new Promise<void>((ok, fail) => {
        site.once("error", fail);
        site.listen(port, "127.0.0.1", ok);
      }),
    close: () =>
      new Promise<void>((ok, fail) => site.close((e) => (e ? fail(e) : ok()))),
  };
}
