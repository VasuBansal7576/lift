import { copyFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { runPanel } from './index.ts';
import { installRuntime, applyRuntime } from '../fixer/runtime.ts';
import { readResult } from '../fixer/evaluate.ts';
import { digest } from '../fixer/writer.ts';
import { renderReport } from '../fixer/report.ts';
import type { PanelConfig, PanelTask } from './types.ts';
export async function attachPanel(resultFile:string,task:PanelTask,config?:Partial<PanelConfig>) {
  const r=readResult(resultFile);
  if(!r.gate.passed) throw new Error('Owner panel after-run requires a passed Lift axe/WCAG gate');
  const base=dirname(resolve(resultFile));
  const report=await runPanel({
    pageFactory:async(context)=>{await installRuntime(context);const page=await context.newPage();await page.goto(r.finalUrl,{waitUntil:'domcontentloaded'});return page;},
    task,config,outputDir:resolve(base,'persona-panel'),
    variant:{id:r.spec.id,apply:async page=>{const applied=await applyRuntime(page,r.spec);if(!applied.ok) throw new Error('Gated patch no longer applies');}},
  });
  for(const [stage,run] of [['before',report.before],['after',report.after]] as const) for(const result of run?.results??[]) {
    for(const [field,ext] of [['videoPath','webm'],['screenshotPath','png']] as const) if(result[field]) {
      const name=`panel-${stage}-${result.persona}.${ext}`;
      await copyFile(result[field]!,resolve(base,name));result[field]=name;
    }
  }
  r.personaPanel={...report,specDigest:digest(r.spec)};
  await writeFile(resultFile,JSON.stringify(r,null,2));
  await writeFile(resolve(base,'report.html'),renderReport(r));
  return r.personaPanel;
}
