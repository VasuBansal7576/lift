import { Flagsmith, LocalFileHandler } from "@flagsmith/nodejs";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { EvaluationFlag } from "./scan.ts";
/** Offline identity evaluation: GET document once, no identity or trait persistence, no events. */
export async function localEvaluation(apiUrl: string, serverKey: string) {
  const dir = await mkdtemp(join(tmpdir(), "lift-guardrail-evaluation-"));
  let sdk: Flagsmith | undefined;
  try {
    const response = await fetch(
      new URL("environment-document/", apiUrl.replace(/\/$/, "") + "/"),
      {
        headers: { "X-Environment-Key": serverKey },
        redirect: "error",
        signal: AbortSignal.timeout(20000),
      },
    );
    if (!response.ok)
      throw new Error(
        `Local evaluation document unavailable (${response.status}); identity forcing refused`,
      );
    const path = join(dir, "document.json");
    await writeFile(path, await response.text(), { mode: 0o600 });
    sdk = new Flagsmith({
      offlineMode: true,
      offlineHandler: new LocalFileHandler(path),
      enableAnalytics: false,
      enableEvents: false,
    });
    return {
      evaluate: async (
        identifier: string,
        traits: Array<{
          trait_key: string;
          trait_value: string | number | boolean | null;
        }>,
      ): Promise<EvaluationFlag[]> => {
        if (!identifier || identifier.length > 500)
          throw new Error("Invalid simulated identity");
        const values = Object.fromEntries(
          traits.map((t) => [
            t.trait_key,
            { value: t.trait_value, transient: true },
          ]),
        );
        const evaluated = await sdk!.getIdentityFlags(identifier, values, true);
        return evaluated
          .allFlags()
          .map((f) => ({
            feature: { id: f.featureId, name: f.featureName },
            enabled: f.enabled,
            feature_state_value: f.value,
          }));
      },
      close: async () => {
        await sdk?.close();
        await rm(dir, { recursive: true, force: true });
      },
    };
  } catch (e) {
    await sdk?.close();
    await rm(dir, { recursive: true, force: true });
    throw e;
  }
}
