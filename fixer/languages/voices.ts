import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { languageCode, baseLanguage, identifyLanguages } from "./id.ts";
const exec = promisify(execFile);
export interface Voice {
  name: string;
  language: string;
}
export function parseVoices(text: string): Voice[] {
  return text.split("\n").flatMap((line) => {
    const match = line.match(/^(.+?)\s+([a-z]{2,3}_[A-Za-z0-9_]+)\s+#/);
    const language = match && languageCode(match[2]);
    return match && language ? [{ name: match[1].trim(), language }] : [];
  });
}
export async function availableVoices() {
  if (process.platform !== "darwin") return [];
  return parseVoices(
    (await exec("say", ["-v", "?"], { timeout: 5000 })).stdout,
  );
}
export function chooseVoice(lang: string, voices: Voice[]) {
  const canonical = languageCode(lang);
  let script: string | undefined;
  try {
    script = canonical
      ? new Intl.Locale(canonical).maximize().script
      : undefined;
  } catch {
    /* invalid language */
  }
  return (
    voices.find((v) => v.language === canonical) ||
    voices.find(
      (v) =>
        baseLanguage(v.language) === baseLanguage(canonical) &&
        new Intl.Locale(v.language).maximize().script === script,
    ) ||
    voices.find((v) => baseLanguage(v.language) === baseLanguage(canonical)) ||
    null
  );
}
export async function hearPassage(
  text: string,
  lang: string,
  file: string,
  voices?: Voice[],
) {
  const voice = chooseVoice(lang, voices || (await availableVoices()));
  if (!voice)
    return {
      generated: false,
      language: lang,
      reason: "No installed voice for language",
      voice: null,
    };
  // Never insert English diagnostic role names into the native-language spoken text.
  await exec(
    "nice",
    ["-n", "15", "say", "-v", voice.name, "-o", file, "--", text],
    { timeout: 60000 },
  );
  return { generated: true, language: lang, voice: voice.name, file };
}
export async function hearPageBlocks(
  blocks: { text: string; lang?: string }[],
  outPrefix: string,
) {
  const voices = await availableVoices();
  const detected = await identifyLanguages(
    blocks.map((b) => b.text),
    12,
  );
  const results = [];
  for (const [i, block] of blocks.entries()) {
    const lang =
      detected[i].language ||
      (baseLanguage(detected[i].candidate) === baseLanguage(block.lang)
        ? languageCode(block.lang)
        : null);
    results.push(
      lang
        ? await hearPassage(block.text, lang, `${outPrefix}-${i}.aiff`, voices)
        : {
            generated: false,
            language: null,
            reason: "Unknown passage language",
            voice: null,
          },
    );
  }
  return results;
}
