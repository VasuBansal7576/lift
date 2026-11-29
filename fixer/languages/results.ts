import { baseLanguage } from "./core.ts";
/** Summarise each measured stage independently: abstention is coverage loss, never a wrong confident guess. */
export function languageResults(rows: any[]) {
  const languages = [...new Set<string>(rows.map((r) => r.expected))];
  const byLanguage = Object.fromEntries(
    languages.map((language) => {
      const group = rows.filter((r) => r.expected === language);
      const identified = group.filter((r) => r.detected);
      const decided = identified.filter((r) => r.detected.reliable);
      const repairs = group.flatMap((r) => r.repairs || []);
      return [
        language,
        {
          attempted: group.length,
          measured: group.filter((r) => r.status === "measured").length,
          idMeasured: identified.length,
          candidateCorrect: identified.filter(
            (r) =>
              baseLanguage(r.detected.candidate) === baseLanguage(language),
          ).length,
          decided: decided.length,
          correctDecisions: decided.filter(
            (r) => baseLanguage(r.detected.language) === baseLanguage(language),
          ).length,
          abstained: identified.length - decided.length,
          langFixMeasured: group.filter(
            (r) => r.langFixCorrect !== null && r.langFixCorrect !== undefined,
          ).length,
          correctLangFixes: group.filter((r) => r.langFixCorrect === true)
            .length,
          spokenRepairs: repairs.length,
          outputIDVerified: repairs.filter(
            (r) =>
              r.detected?.reliable &&
              baseLanguage(r.detected.language) ===
                baseLanguage(r.targetLanguage || language),
          ).length,
          outputIDUncertain: repairs.filter((r) => !r.detected?.reliable)
            .length,
          gateMeasured: group.filter(
            (r) => r.gatePass !== null && r.gatePass !== undefined,
          ).length,
          gatePassed: group.filter((r) => r.gatePass === true).length,
          failures: group
            .filter(
              (r) =>
                r.status !== "measured" ||
                !r.languageCorrect ||
                !r.gatePass ||
                r.repairLanguageCorrect === false,
            )
            .map((r) => ({
              url: r.url,
              reason:
                r.error ||
                (!r.detected?.reliable
                  ? "ID abstained"
                  : !r.gatePass
                    ? "New axe findings; candidate blocked"
                    : "Output ID uncertain or mismatched; inspect literal-copy provenance"),
            })),
        },
      ];
    }),
  );
  const identified = rows.filter((r) => r.detected),
    decided = identified.filter((r) => r.detected.reliable);
  return {
    score:
      rows.filter(
        (r) => r.status === "measured" && r.languageCorrect && r.gatePass,
      ).length / Math.max(1, rows.length),
    metrics: {
      attempted: rows.length,
      measured: rows.filter((r) => r.status === "measured").length,
      languages: languages.length,
      idMeasured: identified.length,
      candidateCorrect: identified.filter(
        (r) => baseLanguage(r.detected.candidate) === baseLanguage(r.expected),
      ).length,
      decided: decided.length,
      correctDecisions: decided.filter(
        (r) => baseLanguage(r.detected.language) === baseLanguage(r.expected),
      ).length,
      abstained: identified.length - decided.length,
      byLanguage,
    },
    scope:
      "Combined ID coverage and no-new-axe score; independent stage denominators, not compliance or human semantic verification",
  };
}
