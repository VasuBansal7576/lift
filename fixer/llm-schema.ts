import { Ajv2020 } from "ajv/dist/2020.js";
const ajv = new Ajv2020({ allErrors: true });
const schemas = {
  context: {
    type: "object",
    additionalProperties: false,
    required: ["lang", "labels"],
    properties: {
      lang: {
        anyOf: [
          { type: "null" },
          {
            type: "string",
            pattern: "^[a-zA-Z]{2,8}(?:-[a-zA-Z0-9]{1,8})*$",
            maxLength: 64,
          },
        ],
      },
      labels: {
        type: "array",
        maxItems: 20,
        items: {
          type: "object",
          additionalProperties: false,
          required: ["selector", "text"],
          properties: {
            selector: { type: "string", pattern: "^[0-9]{1,2}$" },
            text: { type: "string", minLength: 1, maxLength: 120 },
          },
        },
      },
    },
  },
  image: {
    type: "object",
    additionalProperties: false,
    required: ["text"],
    properties: {
      text: { anyOf: [{ type: "null" }, { type: "string", maxLength: 300 }] },
    },
  },
};
const imageBatch = {
  type: "object",
  additionalProperties: false,
  required: ["images"],
  properties: {
    images: {
      type: "array",
      maxItems: 32,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["id", "alt", "decorative"],
        properties: {
          id: { type: "string", pattern: "^[0-9]{1,2}$" },
          alt: {
            anyOf: [{ type: "string", maxLength: 300 }, { type: "null" }],
          },
          decorative: { type: "boolean" },
        },
      },
    },
  },
};
const validators = {
  imageBatch: ajv.compile(imageBatch),
  context: ajv.compile(schemas.context),
  image: ajv.compile(schemas.image),
};
export function validateModelValue(
  value: unknown,
  kind: keyof typeof validators,
): void {
  if (!validators[kind](value))
    throw new Error("Model response failed local " + kind + " JSON schema");
}
