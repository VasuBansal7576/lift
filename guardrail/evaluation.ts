import { Flagsmith } from "@flagsmith/nodejs";
import type { EvaluationFlag } from "./scan.ts";
/** Read the environment once, then evaluate transient identities entirely in memory. */
export async function localEvaluation(apiUrl: string, serverKey: string) {
  const base = apiUrl.replace(/\/$/, "") + "/",
    documentUrl = new URL("environment-document/", base);
  const response = await fetch(documentUrl, {
    headers: { "X-Environment-Key": serverKey },
    redirect: "error",
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok)
    throw new Error(
      `Local evaluation document unavailable (${response.status}); identity forcing refused`,
    );
  const document = await response.text();
  // Public SDK local evaluation with a bounded in-memory document source; no temporary key files.
  const sdk = new Flagsmith({
    environmentKey: serverKey,
    apiUrl: base,
    enableLocalEvaluation: true,
    environmentRefreshIntervalSeconds: 3600,
    enableAnalytics: false,
    enableEvents: false,
    fetch: async (input, init) => {
      const url = new URL(
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.href
            : input.url,
      );
      if (url.href !== documentUrl.href || (init?.method ?? "GET") !== "GET")
        throw new Error(
          "Unexpected SDK request refused during local evaluation",
        );
      return new Response(document, {
        headers: { "Content-Type": "application/json" },
      });
    },
  });
  try {
    await sdk.updateEnvironment();
  } catch (e) {
    await sdk.close();
    throw e;
  }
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
      const evaluated = await sdk.getIdentityFlags(identifier, values, true);
      return evaluated
        .allFlags()
        .map((f) => ({
          feature: { id: f.featureId, name: f.featureName },
          enabled: f.enabled,
          feature_state_value: f.value,
        }));
    },
    close: () => sdk.close(),
  };
}
