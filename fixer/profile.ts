import { AsyncLocalStorage } from "node:async_hooks";
export interface PipelineProfile {
  scope?: "audit" | "request";
  auditMs?: number;
  totalMs: number;
  stagesMs: Record<string, number>;
  calls: Record<string, number>;
}
const profiles = new AsyncLocalStorage<PipelineProfile>();
export async function timed<T>(
  stage: string,
  work: () => Promise<T>,
): Promise<T> {
  const p = profiles.getStore();
  if (!p) return work();
  const start = performance.now();
  try {
    return await work();
  } finally {
    p.stagesMs[stage] = (p.stagesMs[stage] || 0) + performance.now() - start;
    p.calls[stage] = (p.calls[stage] || 0) + 1;
  }
}
export async function profile<T>(work: () => Promise<T>) {
  const data: PipelineProfile = {
    scope: "audit",
    totalMs: 0,
    stagesMs: {},
    calls: {},
  };
  const start = performance.now();
  const value = await profiles.run(data, work);
  data.totalMs = performance.now() - start;
  return { value, data };
}
