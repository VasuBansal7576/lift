import { applyPatchSpec } from '../../runtime/runtime.js';
import { serializeSelectorForQuery } from '../../runtime/css-typed.js';
import { createResponses } from '../../runtime/l3-responses.js';
import spec from '../../runtime/checkout-treatment.json';
let patch, responses, annotations = [], overlay;
let xray = false, realState;
const style = document.createElement('style');
style.textContent = `
[data-lift-demo-repair]{outline:2px solid #a34712!important;outline-offset:3px}
[data-lift-demo-repair]:focus-visible{outline:4px solid #075f9e!important;outline-offset:5px}
#lift-demo-xray{position:absolute;inset:0;pointer-events:none;z-index:10000;font:11px/1.3 system-ui;color:#172638}
#lift-demo-xray .repair-tag{position:absolute;max-width:245px;padding:4px 7px;background:#fff4d5;border:1px solid #a34712;border-radius:5px;box-shadow:0 2px 5px #17263820;overflow-wrap:anywhere}
#lift-demo-xray strong,#lift-demo-xray small{display:block}#lift-demo-xray small{font-size:10px;color:#604325}
`;
document.head.append(style);
function announcement(el) {
  const text = (el.textContent || '').trim();
  const name = el.getAttribute('aria-label') ||
    (el.getAttribute('aria-labelledby') || '').split(/\s+/).map(id => document.getElementById(id)?.textContent || '').join(' ').trim() ||
    [...(el.labels || [])].map(label => label.textContent.trim()).join(' ') ||
    el.getAttribute('placeholder') || (el.matches('button,[role=button]') ? text : '');
  if (el.matches('input[type=checkbox]')) return [name, 'checkbox'].filter(Boolean).join(', ');
  if (el.matches('input')) return [name, 'edit text'].filter(Boolean).join(', ');
  if (el.matches('button,[role=button]')) return [name, 'button'].filter(Boolean).join(', ');
  return text === 'Shop' ? 'Shop, text' : text === '💳' ? '💳, text' : 'Text unchanged; contrast improved';
}
function targets() {
  const found = new Map();
  for (const op of spec.ops) {
    if (op.selector || op.trigger) found.set(op.selector || op.trigger, false);
    for (const rule of op.rules || []) if (rule.declarations.some(d => d.property === 'color')) found.set(serializeSelectorForQuery(rule.selector), true);
  }
  return [...found].map(([selector, contrast]) => ({selector, contrast, before: contrast ? 'low contrast' : announcement(document.querySelector(selector))}));
}
function clearXray() {
  overlay?.remove(); overlay = null;
  for (const el of document.querySelectorAll('[data-lift-demo-repair]')) el.removeAttribute('data-lift-demo-repair');
}
function positionTags() {
  if (!overlay) return;
  const placed = [];
  for (let i = 0; i < annotations.length; i++) {
    const el = document.querySelector(annotations[i].selector), tag = overlay.children[i];
    const r = el?.getBoundingClientRect();
    if (!r || !r.width || !r.height) {tag.hidden = true;continue;}
    tag.hidden = false;
    const width = tag.offsetWidth;
    const left = Math.max(8, Math.min(innerWidth - width - 8, r.right - width));
    let top = Math.max(4, r.top + scrollY - tag.offsetHeight - 4);
    for (const prev of placed) if (left < prev.right && left + width > prev.left && top < prev.bottom && top + tag.offsetHeight > prev.top) top = prev.bottom + 3;
    tag.style.left = `${left}px`; tag.style.top = `${top}px`;
    placed.push({left,right:left+width,top,bottom:top+tag.offsetHeight});
  }
}
function showXray(on) {
  xray = Boolean(on && patch?.ok);
  clearXray();
  if (!xray) return annotations.length;
  overlay = document.createElement('div');
  overlay.id = 'lift-demo-xray'; overlay.setAttribute('aria-hidden', 'true'); overlay.inert = true;
  for (const item of annotations) {
    document.querySelector(item.selector)?.setAttribute('data-lift-demo-repair', '');
    const tag = document.createElement('div'); tag.className = 'repair-tag';
    const now = document.createElement('strong'); now.textContent = item.after;
    const before = document.createElement('small'); before.textContent = `was: ${item.before}`;
    tag.append(now, before); overlay.append(tag);
  }
  document.body.append(overlay); positionTags();
  return annotations.length;
}
addEventListener('resize', positionTags);
window.LiftDemoShop = {
  resetRealJourney() {
    // Fixed sample values keep real visitors from supplying personal/payment data.
    const values = {email:'demo@example.invalid','card-name':'Demo visitor','card-number':'4242 4242 4242 4242','card-exp':'12/30','card-cvc':'123'};
    realState = {
      inputs:Object.keys(values).map(id=>{const input=document.getElementById(id);return {id,value:input.value,readOnly:input.readOnly};}),
      terms:document.getElementById('terms').checked,
      formHidden:document.getElementById('checkout-form').hidden,
      confirmationHidden:document.getElementById('confirmation').hidden,
      converted:window.__LIFT_CONVERTED,convertedAttribute:document.body.dataset.converted,
    };
    for (const [id,value] of Object.entries(values)) {
      const input=document.getElementById(id);input.value=value;input.readOnly=true;
    }
    document.getElementById('terms').checked=false;
    document.getElementById('checkout-form').hidden=false;
    document.getElementById('confirmation').hidden=true;
    document.body.dataset.converted='false';window.__LIFT_CONVERTED=false;
  },
  apply(on) {
    clearXray(); xray = false;
    patch?.undo?.(); patch = null; annotations = [];
    if (on) {
      const before = targets();
      patch = applyPatchSpec(spec);
      if (!patch.ok) throw new Error('Patch gate rejected the treatment');
      annotations = before.map(item => ({...item, after: announcement(document.querySelector(item.selector))}));
    }
    document.documentElement.dataset.liftAppliedVariant = on ? 'treatment' : 'control';
  },
  endRealJourney() {
    if(!realState)return;
    for(const saved of realState.inputs){const input=document.getElementById(saved.id);input.value=saved.value;input.readOnly=saved.readOnly;}
    document.getElementById('terms').checked=realState.terms;
    document.getElementById('checkout-form').hidden=realState.formHidden;
    document.getElementById('confirmation').hidden=realState.confirmationHidden;
    window.__LIFT_CONVERTED=realState.converted;
    if(realState.convertedAttribute===undefined)delete document.body.dataset.converted;
    else document.body.dataset.converted=realState.convertedAttribute;
    realState=null;
  },
  xray: showXray,
  get repairs() {return annotations.map(item => ({...item}));},
  calm(on) {
    if (!responses && on) responses = createResponses(document, {
      undo: () => parent.dispatchEvent(new Event('lift-demo-undo')),
      keep: () => parent.dispatchEvent(new Event('lift-demo-keep')),
      allowContentHiding: false,
    });
    responses?.apply(on ? {overload:true, reading_difficulty:true} : {});
    if (xray) requestAnimationFrame(positionTags);
  },
};
