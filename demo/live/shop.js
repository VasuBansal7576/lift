import { applyPatchSpec } from '../../runtime/runtime.js';
import { createResponses } from '../../runtime/l3-responses.js';
import spec from '../../runtime/checkout-treatment.json';
let patch;
let responses;
window.LiftDemoShop = {
  apply(on) {
    patch?.undo?.();
    patch = null;
    if (on) {
      patch = applyPatchSpec(spec);
      if (!patch.ok) throw new Error('Patch gate rejected the treatment');
    }
    document.documentElement.dataset.liftAppliedVariant = on ? 'treatment' : 'control';
  },
  calm(on) {
    if (!responses && on) responses = createResponses(document, {
      undo: () => parent.dispatchEvent(new Event('lift-demo-undo')),
      keep: () => parent.dispatchEvent(new Event('lift-demo-keep')),
      allowContentHiding: false,
    });
    responses?.apply(on ? {overload:true, reading_difficulty:true} : {});
  },
};
