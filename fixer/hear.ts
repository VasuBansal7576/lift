import { availableVoices, chooseVoice } from "./languages/voices.ts";
import { languageCode, baseLanguage } from "./languages/core.ts";
import type { CDPSession } from "@playwright/test";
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
  language?: string;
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
/** DOM backend ids bind actual AX nodes to inherited author language scopes. */
export async function annotateReadingLanguages(
  session: CDPSession,
  nodes: AxNode[],
): Promise<AxNode[]> {
  const languages = new Map<number, string>();
  try {
    const snapshot = await session.send("DOMSnapshot.captureSnapshot", {
      computedStyles: [],
    });
    for (const doc of snapshot.documents) {
      const inherited: string[] = [];
      for (const [i, backend] of (doc.nodes.backendNodeId || []).entries()) {
        const attrs = doc.nodes.attributes?.[i] || [];
        let own: string | null = null;
        for (let j = 0; j < attrs.length; j += 2)
          if (["lang", "xml:lang"].includes(snapshot.strings[attrs[j]]))
            own = languageCode(snapshot.strings[attrs[j + 1]]);
        inherited[i] =
          own || inherited[doc.nodes.parentIndex?.[i] ?? -1] || "und";
        languages.set(backend, inherited[i]);
      }
    }
  } catch {
    /* Missing language stays unknown, never an English voice fallback. */
  }
  return nodes.map((n) => ({
    ...n,
    language: n.language || languages.get(n.backendDOMNodeId || -1) || "und",
  }));
}
export interface SpeechSegment {
  text: string;
  language: string;
}
export function treeSpeechSegments(
  reading: TreeReading,
  maxWords = 65,
): SpeechSegment[] {
  const nodes = reading.nodes,
    byId = new Map(nodes.map((n) => [n.nodeId, n]));
  const children = new Set(nodes.flatMap((n) => n.childIds || []));
  const visited = new Set<string>(),
    segments: SpeechSegment[] = [];
  let words = 0,
    started = !reading.startNodeId;
  const add = (text: string, language: string) => {
    const previous = segments.at(-1);
    if (previous?.language === language) previous.text += "; " + text;
    else segments.push({ text, language });
  };
  const walk = (n: AxNode) => {
    if (visited.has(n.nodeId)) return;
    visited.add(n.nodeId);
    if (n.nodeId === reading.startNodeId) started = true;
    const role = String(n.role?.value || ""),
      name = String(n.name?.value || "")
        .replace(/\s+/g, " ")
        .trim();
    if (
      started &&
      !n.ignored &&
      spoken.has(role) &&
      (name ? /[\p{L}\p{N}]/u.test(name) : role !== "StaticText")
    ) {
      const language = languageCode(n.language) || "und";
      const text = name
        ? baseLanguage(language) === "en"
          ? `${name}, ${role}`
          : name
        : role;
      const spokenLanguage = name ? language : "en"; // an unnamed role is an English diagnostic, never an invented native name
      let count = text.split(/\s+/).length;
      try {
        count = [
          ...new Intl.Segmenter(spokenLanguage, {
            granularity: "word",
          }).segment(text),
        ].filter((s) => s.isWordLike).length;
      } catch {}
      if (words + count > maxWords) return;
      words += count;
      add(text, spokenLanguage);
      if (name && role !== "StaticText") return;
    }
    for (const id of n.childIds || []) {
      const child = byId.get(id);
      if (child) walk(child);
    }
  };
  for (const root of nodes.filter((n) => !children.has(n.nodeId))) walk(root);
  return segments;
}
function pcmWav(pcm: Buffer): Buffer {
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(22050, 24);
  header.writeUInt32LE(44100, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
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
      nodes: await annotateReadingLanguages(session, nodes),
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
  languageVoices?: { language: string; voice: string }[];
  segments?: SpeechSegment[];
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
    audio = `${prefix}-listen.wav`;
  const voices = await availableVoices();
  let maxWords = 65;
  for (let attempt = 0; attempt < 3; attempt++) {
    const segments = treeSpeechSegments(reading, maxWords);
    if (!segments.length)
      throw new Error("No bounded speakable excerpt in the accessibility tree");
    const selected = segments.map((segment) => ({
      ...segment,
      voice: chooseVoice(segment.language, voices),
    }));
    const unavailable = selected.filter((s) => !s.voice).map((s) => s.language);
    if (unavailable.includes("und"))
      throw new Error(
        "Passage language is unknown; no audio or English fallback",
      );
    if (unavailable.length)
      throw new Error(
        "No installed voice for " +
          [...new Set(unavailable)].join(", ") +
          "; no English fallback",
      );
    reading.transcript = segments.map((s) => s.text).join("; ");
    writeFileSync(join(dir, transcript), reading.transcript + "\n");
    writeFileSync(
      join(dir, `${prefix}-ax.json`),
      JSON.stringify(reading, null, 2),
    );
    const chunks: Buffer[] = [];
    for (const [i, segment] of selected.entries()) {
      const voice = segment.voice!.name;
      const key = JSON.stringify({ voice, wpm, text: segment.text });
      let cached = speechCache.get(key);
      if (!cached) {
        const textFile = join(dir, `${prefix}-speech-${i}.txt`),
          aiff = join(dir, `${prefix}-speech-${i}.aiff`);
        writeFileSync(textFile, segment.text);
        await exec(
          "/usr/bin/say",
          ["-v", voice, "-r", String(wpm), "-f", textFile, "-o", aiff],
          { timeout: 60000 },
        );
        const { stdout } = await exec(
          "ffmpeg",
          [
            "-hide_banner",
            "-loglevel",
            "error",
            "-i",
            aiff,
            "-ac",
            "1",
            "-ar",
            "22050",
            "-f",
            "s16le",
            "-",
          ],
          { encoding: "buffer", maxBuffer: 8 * 1024 * 1024, timeout: 30000 },
        );
        const pcm = Buffer.from(stdout);
        cached = { wav: pcmWav(pcm), pcm };
        if (speechCache.size >= 8)
          speechCache.delete(speechCache.keys().next().value!);
        speechCache.set(key, cached);
      }
      chunks.push(cached.pcm);
    }
    const pcm = Buffer.concat(chunks),
      durationSeconds = pcm.length / 2 / 22050;
    if (durationSeconds <= 20) {
      writeFileSync(join(dir, audio), pcmWav(pcm));
      return {
        audio,
        transcript,
        waveform: pcmWaveform(pcm),
        durationSeconds,
        voice: [...new Set(selected.map((s) => s.voice!.name))].join(" / "),
        wordsPerMinute: wpm,
        segments: selected.map(({ text, language }) => ({ text, language })),
        languageVoices: selected.map((s) => ({
          language: s.language,
          voice: s.voice!.name,
        })),
      };
    }
    maxWords = Math.max(2, Math.floor((maxWords * 18) / durationSeconds));
  }
  throw new Error(
    "Native voice excerpt exceeded the duration budget; no audio claimed",
  );
}

export interface PageAudio {
  label: string;
  before?: AudioClip;
  after?: AudioClip;
  unavailable: string[];
}
/** An unknown original language must not suppress a correctly repaired native reading. */
export async function renderTreeAudioPair(
  before: TreeReading,
  after: TreeReading | undefined,
  dir: string,
): Promise<PageAudio> {
  const result: PageAudio = {
    label:
      "Synthesised reading of the real Chromium accessibility tree; not VoiceOver/NVDA",
    unavailable: [],
  };
  for (const [prefix, reading] of [
    ["before", before],
    ["after", after],
  ] as const) {
    if (!reading) {
      result.unavailable.push(
        `${prefix}: candidate did not pass the full safety gate`,
      );
      continue;
    }
    try {
      result[prefix] = await renderTreeAudio(reading, dir, prefix);
    } catch (e) {
      result.unavailable.push(`${prefix}: ${(e as Error).message}`);
    }
  }
  return result;
}
