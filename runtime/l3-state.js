/** Shared pure hysteresis; independent machine per need. */
export function initialHysteresis() {
  return {
    overstimulated: false,
    enterStartedAt: null,
    exitStartedAt: null,
    lastChangeAt: null,
    cooldownUntil: 0,
  };
}

export function hysteresisPhase(state, now) {
  if (now < state.cooldownUntil) return "cooldown";
  if (state.overstimulated)
    return state.exitStartedAt != null ? "exit_pending" : "overstimulated";
  return state.enterStartedAt != null ? "enter_pending" : "calm";
}

export function stepHysteresis(state, score, now, cfg = {}) {
  const enterThreshold = cfg.enterThreshold ?? 0.62;
  const exitThreshold = cfg.exitThreshold ?? 0.38;
  const enterHoldMs = cfg.enterHoldMs ?? 1_500;
  const exitHoldMs = cfg.exitHoldMs ?? 8_000;
  const cooldownMs = cfg.cooldownMs ?? 10_000;
  if (exitThreshold >= enterThreshold) {
    throw new Error("exitThreshold must be strictly lower than enterThreshold");
  }
  const next = { ...state };
  if (now < next.cooldownUntil) {
    next.enterStartedAt = null;
    next.exitStartedAt = null;
    return { state: next, event: "none" };
  }
  if (!next.overstimulated) {
    next.exitStartedAt = null;
    if (score >= enterThreshold) {
      if (next.enterStartedAt == null) next.enterStartedAt = now;
      if (now - next.enterStartedAt >= enterHoldMs) {
        next.overstimulated = true;
        next.enterStartedAt = null;
        next.lastChangeAt = now;
        next.cooldownUntil = now + cooldownMs;
        return { state: next, event: "enter" };
      }
    } else {
      next.enterStartedAt = null;
    }
    return { state: next, event: "none" };
  }
  next.enterStartedAt = null;
  if (score < exitThreshold) {
    if (next.exitStartedAt == null) next.exitStartedAt = now;
    if (now - next.exitStartedAt >= exitHoldMs) {
      next.overstimulated = false;
      next.exitStartedAt = null;
      next.lastChangeAt = now;
      next.cooldownUntil = now + cooldownMs;
      return { state: next, event: "exit" };
    }
  } else {
    next.exitStartedAt = null;
  }
  return { state: next, event: "none" };
}
