import { build } from "esbuild";
import {
  Miniflare,
  convertV4MiniflareOptions,
  Response as LocalResponse,
  fetch as localFetch,
} from "miniflare";
import { resolve } from "node:path";
import type { PatchSpec } from "../../shared/patch-spec.ts";
import type { NativeBundle } from "../../fixer/native.ts";
/** Test/replay harness. Mock Flagsmith is explicit; optional real backend never changes origin content. */
export async function nativeWorkerHarness(input: {
  html: string;
  bundle: NativeBundle;
  spec: PatchSpec;
  realFlags?: { apiUrl: string; environmentKey: string; flagName: string };
  port?: number;
}) {
  let html = input.html,
    selected: string | null = input.spec.id,
    flagsDown = false,
    csp = input.bundle.csp,
    flagRequests = 0;
  const origin = input.bundle.origin,
    apiUrl = input.realFlags?.apiUrl || "http://flags.test/api/v1/";
  const code = await build({
    stdin: {
      contents:
        "import {handleRequest} from './edge/lib/handler.js';export default {fetch:handleRequest};",
      resolveDir: resolve("."),
    },
    bundle: true,
    write: false,
    format: "esm",
    platform: "browser",
  });
  const worker = new Miniflare(
    convertV4MiniflareOptions({
      host: "127.0.0.1",
      port: input.port || 4329,
      modules: true,
      script: code.outputFiles[0].text,
      compatibilityDate: "2025-11-27",
      bindings: {
        ORIGIN: origin,
        FLAGSMITH_API_URL: apiUrl,
        FLAGSMITH_ENVIRONMENT_KEY:
          input.realFlags?.environmentKey || "public-mock-key",
        FLAGSMITH_FLAG_NAME: input.realFlags?.flagName || "lift_edge_spec",
        FLAGSMITH_EVAL_TIMEOUT_MS: "3000",
        LIFT_NATIVE_REWRITE: "true",
      },
      kvNamespaces: ["SPECS"],
      outboundService: async (request) => {
        if (request.url.startsWith(origin + "/"))
          return new LocalResponse(html, {
            headers: {
              "Content-Type": "text/html; charset=utf-8",
              ...(csp ? { "Content-Security-Policy": csp } : {}),
            },
          });
        if (request.url.startsWith(apiUrl)) {
          flagRequests++;
          if (flagsDown)
            return new LocalResponse("unavailable", { status: 503 });
          if (input.realFlags) return localFetch(request);
          return new LocalResponse(
            JSON.stringify({
              flags: [
                {
                  feature: { name: "lift_edge_spec" },
                  enabled: true,
                  feature_state_value: selected,
                },
              ],
            }),
            { headers: { "Content-Type": "application/json" } },
          );
        }
        return new LocalResponse("Unexpected outbound request refused", {
          status: 502,
        });
      },
    }),
  );
  try {
    // Miniflare's KV type differs across @cloudflare/workers-types versions; use the stable subset.
    const kv = (await worker.getKVNamespace("SPECS")) as unknown as {
      put(key: string, value: string): Promise<void>;
      get(key: string): Promise<string | null>;
    };
    await kv.put(input.spec.id, JSON.stringify(input.spec));
    await kv.put("native:" + input.spec.id, JSON.stringify(input.bundle));
    return {
      worker,
      kv,
      get flagRequests() {
        return flagRequests;
      },
      get url() {
        return worker.ready.then((u) => u.origin);
      },
      source(value: string) {
        html = value;
      },
      select(value: string | null) {
        selected = value;
      },
      unavailable(value: boolean) {
        flagsDown = value;
      },
      policy(value: string) {
        csp = value;
      },
      fetch: (path = "/", headers: Record<string, string> = {}) =>
        worker.dispatchFetch("http://edge.local" + path, {
          headers: {
            "Sec-Fetch-Dest": "document",
            Accept: "text/html",
            ...headers,
          },
        }),
      close: () => worker.dispose(),
    };
  } catch (error) {
    await worker.dispose();
    throw error;
  }
}
