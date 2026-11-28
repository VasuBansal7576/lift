export const CSS_STATES: readonly string[];
export const CSS_RULE_LIMIT: number;
export const CSS_DECL_LIMIT: number;
export const CSS_IDENT_MAX: number;

export function cssEscapeIdent(ident: string): string;
export function emitCssNumber(n: number): string | null;
export function cssColorToRgb(value: string): [number, number, number] | null;
export function relativeLuminance(r: number, g: number, b: number): number;
export function contrastRatio(fg: number[], bg: number[]): number;
export function serializeSelectorForQuery(selector: {
  path?: number[];
  tag?: string;
  classes?: string[];
  id?: string;
  state?: string;
}): string;
export function serializeSelector(selector: {
  path?: number[];
  tag?: string;
  classes?: string[];
  id?: string;
  state?: string;
}): string;
export function serializeCss(
  rules: {
    selector: { path?: number[];
  tag?: string; classes?: string[]; id?: string; state?: string };
    declarations: { property: string; important?: boolean; value: string }[];
  }[],
): string;
export function parseCssRules(
  rawRules: unknown,
  index: number,
):
  | { error: string }
  | {
      rules: {
        selector: { path?: number[];
  tag?: string; classes?: string[]; id?: string; state?: string };
        declarations: { property: string; important?: boolean; value: string }[];
      }[];
      css: string;
    };
