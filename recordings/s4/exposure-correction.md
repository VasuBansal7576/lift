# Exposure correction (2026-11-28)

The initial 24 visits and the interrupted additional batch used `feature_state_value` as exposure.value. Flagsmith Node SDK9.1.0 getExperimentFlag instead sends the authoritative `flag.variant` and `metadata.experiment_id`. These original rows are retained, never silently repaired or relabelled. They appear under JSON-string groups and are excluded from claims about the valid `control` and `calm` groups.

The fresh160-attempt cohort uses scripts/l3-exposure.mjs, with a regression test proving changes to feature_state_value cannot affect the exposure key. All outcome decisions still depend only on observed DOM barriers and the completed task. No outcome has been changed based on a variant key.

Flagsmith2.295.2's own services/statistics code requires at least50 identities and5 conversions in each arm for occurrence-metric inference. Task completion is the primary metric; a zero-abandonment treatment can still have no abandonment inference because of that product floor. Report actual server results, including legacy groups and any missing metrics.
