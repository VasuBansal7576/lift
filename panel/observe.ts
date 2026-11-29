import { spawnSync } from 'node:child_process';
import type { CDPSession, Page } from '@playwright/test';
import type { PersonaId } from './types.ts';
export interface AXItem { role: string; name: string; states: Record<string, unknown> }
export interface Word { text: string; x: number; y: number; width: number; height: number }
export interface Observation {
  kind: 'accessibility' | 'focus' | 'screenshot-ocr';
  items?: AXItem[];
  words?: Word[];
  width?: number;
  height?: number;
  note?: string;
}
export async function accessibility(cdp: CDPSession): Promise<AXItem[]> {
  const { nodes } = await cdp.send('Accessibility.getFullAXTree');
  return nodes.filter((n) => !n.ignored).map((n) => ({
    role: String(n.role?.value ?? ''), name: String(n.name?.value ?? ''),
    states: Object.fromEntries((n.properties ?? []).filter((p) => ['focused', 'focusable', 'disabled', 'checked', 'expanded', 'selected', 'value', 'required', 'level'].includes(p.name)).map((p) => [p.name, p.value.value])),
  }));
}
export function ocr(png: Buffer): Word[] {
  const p = spawnSync('tesseract', ['stdin', 'stdout', '--psm', '11', 'tsv'], {
    input: png, encoding: 'utf8', timeout: 6000, maxBuffer: 1024 * 1024,
    env: { ...process.env, OMP_THREAD_LIMIT: '1', OMP_NUM_THREADS: '1' },
  });
  if (p.status !== 0) return [];
  const groups = new Map<string, Word>();
  for (const line of p.stdout.split('\n').slice(1)) {
    const r = line.split('\t');
    if (r[0] !== '5' || Number(r[10]) < 45 || !r[11]?.trim()) continue;
    const x = Number(r[6]), y = Number(r[7]), width = Number(r[8]), height = Number(r[9]);
    const key = r.slice(1, 5).join('-'), prior = groups.get(key);
    if (prior) { const right = Math.max(prior.x + prior.width, x + width); const bottom = Math.max(prior.y + prior.height, y + height); prior.x = Math.min(prior.x, x); prior.y = Math.min(prior.y, y); prior.width = right - prior.x; prior.height = bottom - prior.y; prior.text += ` ${r[11].trim()}`; }
    else groups.set(key, { text: r[11].trim(), x, y, width, height });
  }
  return [...groups.values()].slice(0, 120);
}
export async function observe(page: Page, cdp: CDPSession, persona: PersonaId): Promise<{ observation: Observation; png?: Buffer }> {
  if (persona === 'blind' || persona === 'keyboard') {
    const items = await accessibility(cdp);
    return { observation: persona === 'blind' ? { kind: 'accessibility', items: items.slice(0, 180) } : { kind: 'focus', items: items.filter((x) => x.states.focused).slice(-1) } };
  }
  const png = await page.screenshot({ type: 'png', timeout: 6000 });
  const size = page.viewportSize()!;
  return { observation: { kind: 'screenshot-ocr', words: ocr(png), ...size, note: 'OCR of the actual viewport screenshot; no DOM targets. Unread text and icons may be missed.' }, png };
}
