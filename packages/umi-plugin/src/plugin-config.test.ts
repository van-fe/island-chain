import { createRequire } from "node:module";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { createUmiPluginSchema } from "./plugin-config";

const app = createRequire(resolve("examples/offer-stack-app/package.json"));
const umi = createRequire(app.resolve("umi/package.json"));
const preset = createRequire(umi.resolve("@umijs/preset-umi/package.json"));
const joi = preset("@umijs/utils/compiled/@hapi/joi");
const { z: zod } = preset("@umijs/utils/compiled/zod");

describe("Umi configuration schema generations", () => {
  it("validates the same native-plugin options with real legacy Joi and current Zod", () => {
    const legacy = createUmiPluginSchema(joi);
    const modern = createUmiPluginSchema({ ...joi, zod });
    for (const value of [{}, { globalName: "offer_App$", standalone: false }, { standalone: true }]) {
      expect("validate" in legacy && legacy.validate(value).error).toBeUndefined();
      expect("safeParse" in modern && modern.safeParse(value).success).toBe(true);
    }
    for (const value of [{ globalName: "offer.app" }, { globalName: "" }, { standalone: "false" }]) {
      expect("validate" in legacy && legacy.validate(value).error).toBeTruthy();
      expect("safeParse" in modern && modern.safeParse(value).success).toBe(false);
    }
  });
});
