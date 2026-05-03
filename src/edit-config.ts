import fs from "node:fs/promises";
import path from "node:path";
import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import YAML from "yaml";
import { z } from "zod";

import { ConfigSchema } from "./schema.js";

type EditableField = {
  path: string[];
  label: string;
  schema: z.ZodTypeAny;
  currentValue: unknown;
  typeLabel: string;
};

const fileArg = process.argv[2] ?? "config.example.yaml";
const filePath = path.resolve(process.cwd(), fileArg);

function unwrapSchema(schema: z.ZodTypeAny): z.ZodTypeAny {
  let current: z.ZodTypeAny = schema;

  while (true) {
    if (
      current instanceof z.ZodOptional ||
      current instanceof z.ZodNullable ||
      current instanceof z.ZodDefault ||
      current instanceof z.ZodCatch ||
      current instanceof z.ZodEffects
    ) {
      current =
        (current as any)._def.innerType ??
        (current as any)._def.schema ??
        current;
      continue;
    }

    return current;
  }
}

function getObjectShape(
  schema: z.ZodObject<any>,
): Record<string, z.ZodTypeAny> {
  const def = schema._def as any;
  if (typeof def.shape === "function") {
    return def.shape();
  }

  if (def.shape && typeof def.shape === "object") {
    return def.shape;
  }

  return schema.shape;
}

function describeSchema(schema: z.ZodTypeAny): string {
  const current = unwrapSchema(schema);

  if (current instanceof z.ZodString) return "string";
  if (current instanceof z.ZodNumber) return "number";
  if (current instanceof z.ZodBoolean) return "boolean";
  if (current instanceof z.ZodArray)
    return `array<${describeSchema((current as any)._def.type)}>`;
  if (current instanceof z.ZodEnum)
    return `enum(${current.options.join(", ")})`;
  if (current instanceof z.ZodNativeEnum) return "native enum";
  if (current instanceof z.ZodLiteral)
    return `literal(${JSON.stringify((current as any)._def.value)})`;
  if (current instanceof z.ZodObject) return "object";

  return current._def?.typeName ?? "unknown";
}

function collectEditableFields(
  schema: z.ZodTypeAny,
  prefix: string[] = [],
): EditableField[] {
  const current = unwrapSchema(schema);

  if (current instanceof z.ZodObject) {
    const shape = getObjectShape(current);
    return Object.entries(shape).flatMap(([key, childSchema]) =>
      collectEditableFields(childSchema, [...prefix, key]),
    );
  }

  return [
    {
      path: prefix,
      label: prefix.join("."),
      schema,
      currentValue: undefined,
      typeLabel: describeSchema(schema),
    },
  ];
}

function getValueAtPath(source: unknown, pathParts: string[]): unknown {
  return pathParts.reduce<unknown>((value, part) => {
    if (value == null || typeof value !== "object") {
      return undefined;
    }

    return (value as Record<string, unknown>)[part];
  }, source);
}

function setValueAtPath(
  target: Record<string, unknown>,
  pathParts: string[],
  value: unknown,
): void {
  let cursor: Record<string, unknown> = target;

  for (let index = 0; index < pathParts.length - 1; index += 1) {
    const key = pathParts[index];
    const nextValue = cursor[key];

    if (
      nextValue == null ||
      typeof nextValue !== "object" ||
      Array.isArray(nextValue)
    ) {
      cursor[key] = {};
    }

    cursor = cursor[key] as Record<string, unknown>;
  }

  cursor[pathParts[pathParts.length - 1]] = value;
}

function parseBoolean(raw: string): boolean {
  const normalized = raw.trim().toLowerCase();

  if (["true", "1", "yes", "y", "on"].includes(normalized)) return true;
  if (["false", "0", "no", "n", "off"].includes(normalized)) return false;

  throw new Error(
    "Valeur booléenne invalide. Utilise true/false, yes/no, 1/0, on/off.",
  );
}

function parseArray(raw: string, itemSchema: z.ZodTypeAny): unknown[] {
  const trimmed = raw.trim();

  if (!trimmed) {
    return [];
  }

  const parsedValue = trimmed.startsWith("[")
    ? JSON.parse(trimmed)
    : trimmed
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean);

  if (!Array.isArray(parsedValue)) {
    throw new Error("Le format du tableau est invalide.");
  }

  return parsedValue.map((item) => coerceInput(itemSchema, item));
}

function coerceInput(schema: z.ZodTypeAny, raw: unknown): unknown {
  const current = unwrapSchema(schema);

  if (raw === null || raw === undefined) {
    return raw;
  }

  if (current instanceof z.ZodString) {
    return typeof raw === "string" ? raw : String(raw);
  }

  if (current instanceof z.ZodNumber) {
    if (typeof raw === "number") return raw;

    const value = Number(raw);
    if (Number.isNaN(value)) {
      throw new Error("La valeur doit être un nombre.");
    }

    return value;
  }

  if (current instanceof z.ZodBoolean) {
    if (typeof raw === "boolean") return raw;

    return parseBoolean(String(raw));
  }

  if (current instanceof z.ZodLiteral) {
    const literalValue = (current as any)._def.value;
    return literalValue;
  }

  if (current instanceof z.ZodEnum) {
    const rawText = String(raw);
    if (!current.options.includes(rawText as any)) {
      throw new Error(`Valeur attendue parmi: ${current.options.join(", ")}`);
    }

    return rawText;
  }

  if (current instanceof z.ZodNativeEnum) {
    return raw;
  }

  if (current instanceof z.ZodArray) {
    if (Array.isArray(raw)) {
      return raw.map((item) => coerceInput((current as any)._def.type, item));
    }

    return parseArray(String(raw), (current as any)._def.type);
  }

  if (current instanceof z.ZodObject) {
    if (typeof raw === "object" && raw !== null) {
      return raw;
    }

    return YAML.parse(String(raw));
  }

  return raw;
}

function formatCurrentValue(value: unknown): string {
  if (typeof value === "string") return value;
  return JSON.stringify(value, null, 2) ?? "undefined";
}

async function main(): Promise<void> {
  const fileContent = await fs.readFile(filePath, "utf8");
  const document = YAML.parseDocument(fileContent);
  const parsed = document.toJS();
  const validation = ConfigSchema.safeParse(parsed);

  if (!validation.success) {
    console.error("Le fichier YAML ne correspond pas au schéma attendu:");
    console.error(validation.error.format());
    process.exitCode = 1;
    return;
  }

  const fields = collectEditableFields(ConfigSchema).map((field) => ({
    ...field,
    currentValue: getValueAtPath(validation.data, field.path),
  }));

  if (!process.stdin.isTTY) {
    throw new Error("Ce script doit être lancé dans un terminal interactif.");
  }

  const rl = readline.createInterface({ input, output });

  try {
    while (true) {
      console.log(`\nFichier: ${filePath}`);
      console.log("Choisis la clé à modifier:");

      fields.forEach((field, index) => {
        console.log(
          `${index + 1}. ${field.label} [${field.typeLabel}] = ${formatCurrentValue(field.currentValue)}`,
        );
      });

      console.log("0. Quitter");

      const selection = Number((await rl.question("Votre choix: ")).trim());
      if (
        !Number.isInteger(selection) ||
        selection < 0 ||
        selection > fields.length
      ) {
        console.log("Choix invalide.");
        continue;
      }

      if (selection === 0) {
        break;
      }

      const selectedField = fields[selection - 1];
      const currentValue = getValueAtPath(validation.data, selectedField.path);
      const rawInput = await rl.question(
        `Nouvelle valeur pour ${selectedField.label} (${selectedField.typeLabel}) [${formatCurrentValue(currentValue)}]: `,
      );

      if (!rawInput.trim()) {
        console.log("Modification annulée.");
        continue;
      }

      let candidateValue: unknown;
      try {
        candidateValue = coerceInput(selectedField.schema, rawInput);
      } catch (error) {
        console.error(error instanceof Error ? error.message : String(error));
        continue;
      }

      const candidateConfig = structuredClone(validation.data) as Record<
        string,
        unknown
      >;
      setValueAtPath(candidateConfig, selectedField.path, candidateValue);

      const revalidation = ConfigSchema.safeParse(candidateConfig);
      if (!revalidation.success) {
        console.error("La mise à jour ne respecte pas le schéma:");
        console.error(revalidation.error.format());
        continue;
      }

      document.setIn(selectedField.path, candidateValue);
      await fs.writeFile(filePath, `${document.toString()}`, "utf8");
      validation.data = revalidation.data;
      selectedField.currentValue = getValueAtPath(
        validation.data,
        selectedField.path,
      );

      console.log("Fichier sauvegardé.");
    }
  } finally {
    rl.close();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
