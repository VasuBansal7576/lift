/** Match Flagsmith Node SDK getExperimentFlag: variant key, never JSON feature value. */
export function exposureFromEvaluation(flag, identifier) {
  const experiment = flag?.metadata?.experiment;
  if (
    flag?.enabled !== true ||
    experiment?.in_experiment !== true ||
    !Number.isInteger(experiment.id) ||
    typeof flag.variant !== "string" ||
    !flag.variant
  )
    throw new Error("No authoritative enrolled variant key");
  return {
    identifier,
    value: flag.variant,
    metadata: { simulated: true, experiment_id: experiment.id },
  };
}
