import { CSS_PROPERTIES, CSS_STATES } from "../../../shared/patch-spec.ts";
const string = { type: "string" };
const object = (
  properties: Record<string, unknown>,
  required = Object.keys(properties),
) => ({ type: "object", properties, required, additionalProperties: false });
/** Keep provider constraints shallow. Runtime parsePatchSpec enforces the narrow operation/CSS enums locally. */
export function populationSchema(
  count: number,
  nodes: Array<{ tag: string; css: { id?: string; classes?: string[] } }> = [],
) {
  const hosts = nodes.filter(
    (n) => !["input", "select", "textarea", "form"].includes(n.tag),
  );
  const ids = [...new Set(hosts.flatMap((n) => (n.css.id ? [n.css.id] : [])))];
  const classes = [...new Set(hosts.flatMap((n) => n.css.classes ?? []))];
  const state = { type: "string", enum: ["focus-visible"] };
  const selector = {
    anyOf: [
      object(
        { id: ids.length ? { type: "string", enum: ids } : string, state },
        ["id"],
      ),
      object(
        {
          tag: {
            type: "string",
            enum: [
              "p",
              "a",
              "button",
              "div",
              "span",
              "label",
              "h1",
              "h2",
              "fieldset",
            ],
          },
          classes: {
            type: "array",
            items: classes.length ? { type: "string", enum: classes } : string,
            minItems: 1,
          },
          state,
        },
        ["classes"],
      ),
    ],
  };
  const rule = object({
    selector,
    declarations: {
      type: "array",
      items: object({
        property: { type: "string", enum: CSS_PROPERTIES },
        value: {
          type: "string",
          enum: [
            "1px",
            "2px",
            "3px",
            "4px",
            "8px",
            "12px",
            "16px",
            "18px",
            "20px",
            "24px",
            "32px",
            "40px",
            "44px",
            "48px",
            "56px",
            "64px",
            "1",
            "1.4",
            "1.5",
            "1.6",
            "2",
            "normal",
            "bold",
            "600",
            "solid",
            "pointer",
            "default",
            "#111111",
            "#ffffff",
            "#0044aa",
            "#003366",
            "#000000",
          ],
        },
      }),
    },
  });
  const operation = object(
    {
      op: {
        type: "string",
        enum: [
          "setAttribute",
          "setText",
          "wrapLabel",
          "promoteToControl",
          "toggleDisclosure",
          "injectCSS",
        ],
      },
      selector: string,
      name: {
        type: "string",
        enum: [
          "tabindex",
          "role",
          "alt",
          "lang",
          "title",
          "aria-label",
          "aria-labelledby",
          "aria-describedby",
          "aria-controls",
          "aria-required",
          "aria-invalid",
          "aria-live",
        ],
      },
      value: string,
      text: string,
      as: string,
      trigger: string,
      panel: string,
      id: string,
      rules: { type: "array", items: rule },
    },
    ["op"],
  );
  return object({
    variants: {
      type: "array",
      minItems: count,
      maxItems: count,
      items: object({
        title: string,
        spec: object({
          id: string,
          version: { type: "integer", enum: [0] },
          ops: { type: "array", items: operation },
        }),
      }),
    },
  });
}
