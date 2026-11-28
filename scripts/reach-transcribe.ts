import { writeFileSync } from "node:fs";
import { reachConfig } from "../fixer/reach/model.ts";
import { captions, wordErrorRate } from "../fixer/reach/captions.ts";
const c = reachConfig();
const dir = "/Users/vasu/Desktop/lift-ops/proofs/s6";
for (const file of ["speech", "sintel"]) {
  const r = await captions(
    dir + "/" + file + ".mp4",
    c.whisperModel,
    c.cacheDir + "/captions",
  );
  const reference =
    "Welcome to the local shop. Find a jacket and add it to your cart. Read the total before you go to checkout. This is a demonstration. No real order will be placed.";
  writeFileSync(dir + "/" + file + ".vtt", r.vtt);
  writeFileSync(
    dir + "/" + file + "-transcript.json",
    JSON.stringify(
      {
        ...r,
        ...(file === "speech"
          ? { reference, error: wordErrorRate(reference, r.text) }
          : {
              publicSource: "https://www.w3.org/2010/05/video/mediaevents.html",
              accuracy: "Not independently measured",
            }),
      },
      null,
      2,
    ),
  );
  console.log(
    JSON.stringify({
      file,
      text: r.text,
      ...(file === "speech" ? wordErrorRate(reference, r.text) : {}),
    }),
  );
}
