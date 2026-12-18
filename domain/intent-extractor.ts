import OpenAI from 'openai';
import { TripRequirements } from './model';

const tripRequirementsFormat = {
  type: 'json_schema',
  name: 'trip_requirements',
  strict: true,
  schema: {
    type: 'object',
    additionalProperties: false,
    properties: {
      date: { type: ['string', 'null'] },
      time: { type: ['string', 'null'] },
      location: { type: ['string', 'null'] },
      locations: { type: 'array', items: { type: 'string' } },
      anchors: { type: 'array', items: { type: 'string' } },
      activities: { type: 'array', items: { type: 'string' } },
      budget: { type: ['string', 'null'] },
      foodPreferences: { type: 'array', items: { type: 'string' } },
      accessibility: { type: 'array', items: { type: 'string' } },
      transitPreferences: { type: 'array', items: { type: 'string' } },
      hardConstraints: { type: 'array', items: { type: 'string' } },
      softPreferences: { type: 'array', items: { type: 'string' } },
      unknowns: { type: 'array', items: { type: 'string' } },
    },
    required: ['date', 'time', 'location', 'locations', 'anchors', 'activities', 'budget', 'foodPreferences', 'accessibility', 'transitPreferences', 'hardConstraints', 'softPreferences', 'unknowns'],
  },
} as const;

const instructions = `Extract trip-planning requirements from the user's prompt. Do not recommend places or invent facts. Preserve ambiguity in unknowns. Put explicit non-negotiable constraints in hardConstraints and preferences in softPreferences. Use null or empty arrays when the prompt does not provide a value.`;

export async function extractTripRequirements(client: OpenAI, prompt: string): Promise<TripRequirements> {
  const response = await client.responses.create({ model: 'gpt-6.3-astra', instructions, input: prompt, text: { format: tripRequirementsFormat } });
  if (!response.output_text) throw new Error('The model did not return structured trip requirements');
  return JSON.parse(response.output_text) as TripRequirements;
}
