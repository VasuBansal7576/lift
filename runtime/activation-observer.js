/**
 * Passive document_start observer. Safe as a blocking classic script or a module.
 * No DOM walks, event dispatch, eval, network, or listener substitution.
 * window.__liftActivation.has(target, type) proves an observed, durable listener.
 * A late installation never infers handlers that it did not observe.
 */
(function installActivationObserver(global) {
  try {
    if (!global.document || !global.EventTarget || global.__liftActivation?.version === 1) return;
    const listeners = new WeakMap();
    const properties = new WeakMap();
    // Avoid invoking user-defined option getters a second time. Ambiguous option
    // objects remain untrusted activation evidence; native semantics are untouched.
    const info = options => {
      if (typeof options === "boolean") return { capture: options, once: false };
      if (options == null) return { capture: false, once: false };
      const prototype = Object.getPrototypeOf(options);
      if (prototype !== Object.prototype && prototype !== null) return null;
      const result = { capture: false, once: false, signal: undefined };
      for (const name of ["capture", "once", "signal"]) {
        const descriptor = Object.getOwnPropertyDescriptor(options, name);
        if (descriptor && !("value" in descriptor)) return null;
        if (descriptor) result[name] = descriptor.value;
      }
      return result;
    };
    const remember = (target, type, listener, options) => {
      if (typeof type !== "string" || !listener) return;
      if (typeof listener !== "function" && typeof Object.getOwnPropertyDescriptor(listener, "handleEvent")?.value !== "function") return;
      let entries = listeners.get(target);
      if (!entries) { entries = new Map(); listeners.set(target, entries); }
      let registrations = entries.get(listener);
      if (!registrations) { registrations = new Map(); entries.set(listener, registrations); }
      const optionsInfo = info(options);
      if (!optionsInfo) return;
      const key = type + ":" + Boolean(optionsInfo.capture);
      if (!registrations.has(key)) registrations.set(key, { type: type, once: Boolean(optionsInfo.once), signal: optionsInfo.signal });
    };
    const patched = new Set();
    // In browsers Node/Element inherit EventTarget's methods. An embedding may
    // expose its own methods on derived prototypes; observe those too, once.
    for (const targetClass of [global.EventTarget, global.document.defaultView?.EventTarget, global.Node, global.Element, global.HTMLElement]) {
      let proto = targetClass?.prototype;
      while (proto && !Object.hasOwn(proto, "addEventListener")) proto = Object.getPrototypeOf(proto);
      if (!proto || patched.has(proto)) continue;
      patched.add(proto);
      const add = proto.addEventListener, remove = proto.removeEventListener;
      try {
        proto.addEventListener = function(type, listener, options) {
          const result = add.call(this, type, listener, options);
          try { remember(this, type, listener, options); } catch { /* passive */ }
          return result;
        };
        proto.removeEventListener = function(type, listener, options) {
          const result = remove.call(this, type, listener, options);
          try {
            if (typeof type !== "string") return result;
            const registrations = listeners.get(this)?.get(listener);
            const optionsInfo = info(options);
            if (optionsInfo) registrations?.delete(type + ":" + Boolean(optionsInfo.capture));
            else if (registrations) for (const [key, record] of registrations) if (record.type === type) registrations.delete(key);
          } catch { /* passive */ }
          return result;
        };
      } catch { /* unsupported host; the original methods remain authoritative */ }
    }
    // Native on* setters can bypass addEventListener. Wrap only native descriptors;
    // preserve getters, receiver, native return value and descriptor flags.
    // Window owns its on* descriptors on the global object in Chromium.
    const owners = [global, ...[global.Window, global.Document, global.HTMLElement, global.SVGElement].map(host => host?.prototype)];
    for (const owner of owners) {
      if (!owner) continue;
      for (const name of Object.getOwnPropertyNames(owner)) {
        if (!name.startsWith("on")) continue;
        const descriptor = Object.getOwnPropertyDescriptor(owner, name);
        if (!descriptor?.set || !descriptor.configurable) continue;
        try {
          Object.defineProperty(owner, name, { ...descriptor, set(value) {
            descriptor.set.call(this, value);
            try {
              let entries = properties.get(this);
              if (!entries) { entries = new Map(); properties.set(this, entries); }
              const actual = descriptor.get?.call(this);
              if (typeof actual === "function") entries.set(name.slice(2), actual);
              else entries.delete(name.slice(2));
            } catch { /* passive */ }
          } });
        } catch { /* unsupported native descriptor: fail open */ }
      }
    }
    const api = Object.freeze({
      version: 1,
      early: global.document?.readyState === "loading",
      has(target, type = "click") {
        try {
          if (properties.get(target)?.has(type)) return true;
          const entries = listeners.get(target);
          if (!entries) return false;
          for (const registrations of entries.values()) for (const record of registrations.values())
            if (record.type === type && !record.once && !record.signal?.aborted) return true;
        } catch { /* no observed authority */ }
        return false;
      },
    });
    Object.defineProperty(global, "__liftActivation", { value: api, enumerable: false, writable: false, configurable: false });
  } catch { /* observation must never prevent the original page from running */ }
})(typeof window !== "undefined" ? window : globalThis);
