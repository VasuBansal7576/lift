import { chromium, type Browser, type Page } from "@playwright/test";
import { mkdirSync, mkdtempSync, renameSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { SCAN_PAGE_SECRETS_SOURCE, assertNoServerKeyVisible } from "./redact.ts";

/** Assertions read the actual document; they never hide or rewrite its content. */
export async function assertProofPageSafe(page: Pick<Page,"evaluate"|"url">, privateValues: readonly string[] = []) {
  const text = String(await page.evaluate(SCAN_PAGE_SECRETS_SOURCE));
  assertNoServerKeyVisible(text);
  assertNoServerKeyVisible(page.url());
  if (privateValues.some(value=>value.length>=4 && text.includes(value))) throw new Error("private credential present in captured document");
}

/** Portable capture for scripted proof flows. Only its own browser/context is closed.
 * Callers supply real Playwright input in `run`; the final file is a WebM.
 */
export async function recordBrowserProof(opts: {
  url:string; outFile:string; run:(page:Page)=>Promise<void>; privateValues?:readonly string[];
}) {
  if (!opts.outFile.endsWith(".webm")) throw new Error("recordVideo output must use .webm");
  const dir=mkdtempSync(join(tmpdir(),"lift-browser-proof-"));
  let browser:Browser|undefined;
  let completed=false;
  let path:string|undefined;
  try {
    browser=await chromium.launch({headless:false});
    const context=await browser.newContext({viewport:{width:1280,height:800},recordVideo:{dir,size:{width:1280,height:800}}});
    const page=await context.newPage();
    let watching=true;
    let violation:unknown;
    try {
      await page.goto(opts.url,{waitUntil:"domcontentloaded"});
      await assertProofPageSafe(page,opts.privateValues);
      const monitor=(async()=>{
        while(watching) {
          try {await assertProofPageSafe(page,opts.privateValues);}
          catch(error) {
            if (!/Execution context was destroyed|Cannot find context with specified id/.test(String(error))) {violation=error;await context.close();return;}
          }
          await new Promise(resolve=>setTimeout(resolve,200));
        }
      })();
      try {await opts.run(page);await assertProofPageSafe(page,opts.privateValues);}
      finally {watching=false;await monitor;}
      if (violation) throw violation;
      await context.close();
      path=await page.video()?.path();
      completed=true;
    } finally {await context.close();}
  } finally {
    try {await browser?.close();}
    finally {
      try {
        if (completed && path) {
          mkdirSync(dirname(opts.outFile),{recursive:true});
          renameSync(path,opts.outFile);
        }
      } finally {rmSync(dir,{recursive:true,force:true});}
    }
  }
}
