import type { Page } from "@playwright/test";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const exec = promisify(execFile);
// Bounded per-process speech cache: identical real excerpts need no second synthesis.
const speechCache = new Map<string, { wav: Buffer; pcm: Buffer }>();
export interface AxNode {
  nodeId: string;
  childIds?: string[];
  ignored?: boolean;
  role?: { value?: unknown };
  name?: { value?: unknown };
  backendDOMNodeId?: number;
}
export interface TreeReading {
  source: "Chromium CDP Accessibility.getFullAXTree";
  nodes: AxNode[];
  transcript: string;
  startNodeId?: string;
}
const spoken = new Set([
  "heading",
  "link",
  "button",
  "textbox",
  "searchbox",
  "combobox",
  "checkbox",
  "radio",
  "image",
  "slider",
  "spinbutton",
  "menuitem",
  "tab",
  "StaticText",
]);
/** Depth-first childIds follow the browser's exposed reading order. Suppress duplicate text descendants of named controls. */
export function treeTranscript(
  nodes: AxNode[],
  maxWords = 65,
  startNodeId?: string,
): string {
  const byId = new Map(nodes.map((n) => [n.nodeId, n]));
  const children = new Set(nodes.flatMap((n) => n.childIds || []));
  const visited = new Set<string>(),
    lines: string[] = [];
  let words = 0,
    started = !startNodeId;
  const walk = (n: AxNode) => {
    if (visited.has(n.nodeId)) return;
    visited.add(n.nodeId);
    const role = String(n.role?.value || ""),
      name = String(n.name?.value || "")
        .replace(/\s+/g, " ")
        .trim();
    if (n.nodeId === startNodeId) started = true;
    if (started && !n.ignored && spoken.has(role)) {
      const line = name ? `${name}, ${role}` : role;
      const count = line.split(/\s+/).length;
      if (words + count > maxWords) return;
      lines.push(line);
      words += count;
      if (name && role !== "heading" && role !== "StaticText") return;
      // A heading's accessible name already contains its text.
      if (name && role === "heading") return;
    }
    for (const id of n.childIds || []) {
      const child = byId.get(id);
      if (child) walk(child);
    }
  };
  for (const root of nodes.filter((n) => !children.has(n.nodeId))) walk(root);
  return lines.join("; ");
}
export async function captureReading(
  page: Page,
  focusSelector?: string,
): Promise<TreeReading> {
  const session = await page.context().newCDPSession(page);
  try {
    const { nodes } = await session.send("Accessibility.getFullAXTree");
    let startNodeId: string | undefined;
    if (focusSelector)
      try {
        const { root } = await session.send("DOM.getDocument");
        const { nodeId } = await session.send("DOM.querySelector", {
          nodeId: root.nodeId,
          selector: focusSelector,
        });
        if (nodeId) {
          const { node } = await session.send("DOM.describeNode", { nodeId });
          startNodeId = nodes.find(
            (n) => !n.ignored && n.backendDOMNodeId === node.backendNodeId,
          )?.nodeId;
        }
      } catch {
        /* Unsupported/absent selector uses the ordinary opening excerpt. */
      }
    return {
      source: "Chromium CDP Accessibility.getFullAXTree",
      nodes,
      startNodeId,
      transcript: treeTranscript(nodes, 65, startNodeId),
    };
  } finally {
    await session.detach();
  }
}
export interface AudioClip {
  audio: string;
  transcript: string;
  waveform: number[];
  durationSeconds: number;
  voice: string;
  wordsPerMinute: number;
}
export function pcmWaveform(data: Buffer, buckets = 80): number[] {
  const samples = Math.floor(data.length / 2);
  return Array.from({ length: buckets }, (_, b) => {
    let peak = 0;
    for (
      let i = Math.floor((b * samples) / buckets);
      i < Math.floor(((b + 1) * samples) / buckets);
      i++
    )
      peak = Math.max(peak, Math.abs(data.readInt16LE(i * 2)) / 32768);
    return Math.round(peak * 1000) / 1000;
  });
}
export async function renderTreeAudio(
  reading: TreeReading,
  dir: string,
  prefix: "before" | "after",
  wpm = 300,
): Promise<AudioClip> {
  if (process.platform !== "darwin")
    throw new Error(
      "Hear your page currently requires macOS say; no substitute transcript is generated",
    );
  if (!reading.transcript.trim())
    throw new Error("No speakable accessibility-tree nodes; no audio claimed");
  if (!Number.isInteger(wpm) || wpm < 200 || wpm > 400)
    throw new Error("Speech rate must be 200..400 wpm");
  const transcript = `${prefix}-listen.txt`,
    aiff = join(dir, `${prefix}-listen.aiff`),
    audio = `${prefix}-listen.wav`;
  let maxWords = 65;
  for (let attempt = 0; attempt < 3; attempt++) {
    reading.transcript = treeTranscript(
      reading.nodes,
      maxWords,
      reading.startNodeId,
    );
    if (!reading.transcript.trim())
      throw new Error("No bounded speakable excerpt in the accessibility tree");
    writeFileSync(join(dir, transcript), reading.transcript + "\n");
    writeFileSync(
      join(dir, `${prefix}-ax.json`),
      JSON.stringify(reading, null, 2),
    );
    const key = JSON.stringify({
      voice: "Samantha",
      wpm,
      text: reading.transcript,
    });
    let cached = speechCache.get(key);
    if (!cached) {
      await exec(
        "/usr/bin/say",
        [
          "-v",
          "Samantha",
          "-r",
          String(wpm),
          "-f",
          join(dir, transcript),
          "-o",
          aiff,
        ],
        { timeout: 60000 },
      );
      await exec(
        "ffmpeg",
        [
          "-hide_banner",
          "-loglevel",
          "error",
          "-y",
          "-i",
          aiff,
          "-ac",
          "1",
          "-ar",
          "22050",
          "-c:a",
          "pcm_s16le",
          join(dir, audio),
        ],
        { timeout: 30000 },
      );
      const { stdout } = await exec(
        "ffmpeg",
        [
          "-hide_banner",
          "-loglevel",
          "error",
          "-i",
          join(dir, audio),
          "-f",
          "s16le",
          "-",
        ],
        { encoding: "buffer", maxBuffer: 8 * 1024 * 1024, timeout: 30000 },
      );
      cached = {
        wav: readFileSync(join(dir, audio)),
        pcm: Buffer.from(stdout),
      };
      if (speechCache.size >= 8)
        speechCache.delete(speechCache.keys().next().value!);
      speechCache.set(key, cached);
    } else writeFileSync(join(dir, audio), cached.wav);
    const pcm = cached.pcm,
      durationSeconds = pcm.length / 2 / 22050;
    if (durationSeconds <= 20 || attempt === 2)
      return {
        audio,
        transcript,
        waveform: pcmWaveform(pcm),
        durationSeconds,
        voice: "Samantha",
        wordsPerMinute: wpm,
      };
    maxWords = Math.max(5, Math.floor((maxWords * 18) / durationSeconds));
  }
  throw new Error("Speech export did not complete");
}
