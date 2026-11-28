# Graduate owner-approved Lift repairs into source

URL: http://127.0.0.1:4142/
Spec: url-ddf44222e16343353ac6; SHA-256: 919aa4849303e5ce6c392c8c82c23c9a78c0051bf81d2b0a49190f8253ca8803
Owner approval: 2026-11-28T18:44:03.936Z

Applies evidence-based attribute fixes and guarded typed CSS. Review context-specific labels and image descriptions before shipping.

## Validation

Automated scan gate: true; new axe node/rule violations: 0. Keyboard and accessibility-tree probes are simulations, not full journey or compliance certification. Run the same scan against your staging build after applying.

## Manual translation / limits

- No untranslated operations in this static HTML source.

Apply source.patch with git apply --check, then git apply in a review branch; commit, push and open a GitHub PR using this body. Runtime snippets are a migration bridge, not native template rewrites. Native exports remove runtime safety backstops: review and test before merging.
