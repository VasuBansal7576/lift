import { spawn } from "node:child_process";
import { homedir, loadavg } from "node:os";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
export async function labseSimilarities(
  pairs: [string, string][],
): Promise<number[]> {
  if (pairs.length > 20) throw Error("At most 20 LaBSE pairs per batch");
  if (!pairs.length) return [];
  if (loadavg()[0] > 8) throw Error("LaBSE deferred: machine load above 8");
  const root = `${homedir()}/.cache/lift/s15-models`;
  const python = process.env.LIFT_LANGUAGE_PYTHON || `${root}/py312/bin/python`;
  const model = process.env.LIFT_LABSE_MODEL || `${root}/labse`;
  if (!existsSync(python) || !existsSync(model + "/modules.json"))
    throw Error("Local LaBSE unavailable; meaning gate closed");
  return new Promise((resolve, reject) => {
    const child = spawn(
      "nice",
      [
        "-n",
        "15",
        python,
        fileURLToPath(new URL("./labse.py", import.meta.url)),
        model,
      ],
      {
        stdio: ["pipe", "pipe", "pipe"],
        env: {
          ...process.env,
          OMP_NUM_THREADS: "2",
          TOKENIZERS_PARALLELISM: "false",
        },
      },
    );
    let data = "";
    const timer = setTimeout(() => {
      child.kill();
      reject(Error("LaBSE timeout"));
    }, 90000);
    child.stdout.on("data", (chunk) => {
      data += chunk;
      if (data.length > 10000) child.kill();
    });
    child.stderr.on("data", () => {});
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code !== 0)
        return reject(
          Error("Local LaBSE inference failed; meaning gate closed"),
        );
      try {
        const result = JSON.parse(data);
        if (
          !Array.isArray(result) ||
          result.length !== pairs.length ||
          result.some((v) => !Number.isFinite(v) || v < -1 || v > 1.00001)
        )
          throw Error("Invalid LaBSE scores");
        resolve(result);
      } catch (e) {
        reject(e);
      }
    });
    child.stdin.on("error", () => {});
    child.stdin.end(JSON.stringify(pairs));
  });
}
