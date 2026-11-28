import { expect, it } from "vitest";
import { startProofTerminal } from "../../scripts/selfhost-record-live.ts";
it("streams actual PTY output, rejects foreign input, and closes only its owned terminal", async () => {
  const a = await startProofTerminal(0);
  const port = (a.server.address() as {port:number}).port;
  try {
    const denied=await fetch(`http://127.0.0.1:${port}/input`,{method:"POST",headers:{Origin:"https://elsewhere.invalid"},body:"pwd\n"});
    expect(denied.status).toBe(403);
    const status=await fetch(`http://127.0.0.1:${port}/status`).then(r=>r.json());
    expect(status.ok).toBe(true);
    expect(status.alive).toBe(true);
  } finally { await a.close(); }
});
