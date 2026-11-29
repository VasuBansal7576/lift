import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readdir, readFile, realpath } from "node:fs/promises";
import { dirname, join, relative } from "node:path";

const exec = promisify(execFile);

/** Bind cohorts to the actual local runtime, including uncommitted policy edits. */
export async function panelSourceRevision(modulePath: string): Promise<string> {
  const entry = await realpath(modulePath), root = dirname(entry);
  const files: string[] = [];
  async function walk(dir: string): Promise<void> {
    const entries = await readdir(dir, { withFileTypes: true });
    for (const item of entries) {
      if (item.name.startsWith(".") || item.name === "node_modules") continue;
      const path = join(dir, item.name);
      if (item.isDirectory()) await walk(path);
      else if (item.isFile() && /\.(?:[cm]?[jt]s|json)$/.test(item.name)) files.push(path);
    }
  }
  await walk(root);
  if (!files.includes(entry)) files.push(entry);
  const hash = createHash("sha256");
  for (const file of files.sort()) {
    hash.update(relative(root, file));
    hash.update("\0");
    hash.update(await readFile(file));
    hash.update("\0");
  }
  let head = "unversioned";
  try {
    head = (await exec("git", ["-C", root, "rev-parse", "HEAD"], {
      timeout: 5000,
    })).stdout.trim();
  } catch {
    // A packaged runtime still gets a content identity when Git is unavailable.
  }
  return `${head}:sha256:${hash.digest("hex")}`;
}
