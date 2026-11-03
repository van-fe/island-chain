import type { IApi } from "umi";

type PluginConfig = NonNullable<Parameters<IApi["describe"]>[0]["config"]>;
type SchemaFactory = NonNullable<PluginConfig["schema"]>;
type CurrentSchemaContext = Parameters<SchemaFactory>[0];
type SchemaContext = Omit<CurrentSchemaContext, "zod"> & { zod?: CurrentSchemaContext["zod"] };

const globalNamePattern = /^[A-Za-z_$][\w$]*$/;

/** Umi 4.0 uses Joi directly; later Umi 4 passes a Joi namespace carrying Zod. */
export function createUmiPluginSchema(context: SchemaContext): ReturnType<SchemaFactory> {
  if (context.zod) {
    return context.zod.object({
      globalName: context.zod.string().regex(globalNamePattern, "islandChain.globalName must be a simple identifier without dots.").optional(),
      standalone: context.zod.boolean().optional(),
    });
  }
  return context.object({
    globalName: context.string().pattern(globalNamePattern).optional(),
    standalone: context.boolean().optional(),
  }).strict();
}
