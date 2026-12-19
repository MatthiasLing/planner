import OpenAI from "openai";
import { TripRequirements } from "./model";
import { intentExtractionInstructions } from "./prompts/intent-extraction";

const tripRequirementsFormat = {
  type: "json_schema",
  name: "trip_requirements",
  strict: true,
  schema: {
    type: "object",
    additionalProperties: false,
    properties: {
      geographyMode: {
        type: "string",
        enum: ["location_based", "flexible"],
        description:
          "Use location_based when the prompt names or implies a geographic area; use flexible only when it provides no geographic preference.",
      },
      date: { type: ["string", "null"] },
      time: { type: ["string", "null"] },
      location: {
        type: ["string", "null"],
        description:
          "The city or metro area for the plan. Planner is NYC-only, so resolve ambiguous neighborhood names such as Williamsburg within New York City.",
      },
      locations: { type: "array", items: { type: "string" } },
      anchors: { type: "array", items: { type: "string" } },
      activities: { type: "array", items: { type: "string" } },
      budget: { type: ["string", "null"] },
      foodPreferences: { type: "array", items: { type: "string" } },
      accessibility: { type: "array", items: { type: "string" } },
      transitPreferences: { type: "array", items: { type: "string" } },
      hardConstraints: { type: "array", items: { type: "string" } },
      softPreferences: { type: "array", items: { type: "string" } },
      unknowns: { type: "array", items: { type: "string" } },
    },
    required: [
      "geographyMode",
      "date",
      "time",
      "location",
      "locations",
      "anchors",
      "activities",
      "budget",
      "foodPreferences",
      "accessibility",
      "transitPreferences",
      "hardConstraints",
      "softPreferences",
      "unknowns",
    ],
  },
} as const;

export async function extractTripRequirements(
  client: OpenAI,
  prompt: string,
  model = process.env.LM_STUDIO_MODEL ??
    "lmstudio-community/Qwen3.5-2B-MLX-4bit",
): Promise<TripRequirements> {
  const response = await client.chat.completions.create({
    model,
    messages: [
      { role: "system", content: intentExtractionInstructions },
      { role: "user", content: prompt },
    ],
    response_format: {
      type: "json_schema",
      json_schema: tripRequirementsFormat,
    },
  });
  const content = response.choices[0]?.message.content;
  if (!content)
    throw new Error("The model did not return structured trip requirements");
  return JSON.parse(content) as TripRequirements;
}
