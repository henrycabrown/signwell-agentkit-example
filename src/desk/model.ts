import { anthropic } from '@ai-sdk/anthropic';
import { openai } from '@ai-sdk/openai';
import type { LanguageModel } from 'ai';

/** OpenAI by default. Set MODEL_PROVIDER=anthropic to use Claude instead. MODEL overrides the model ID. */
export function deskModel(): LanguageModel {
  const provider = process.env.MODEL_PROVIDER || 'openai';
  const modelId = process.env.MODEL;
  if (provider === 'anthropic') return anthropic(modelId || 'claude-sonnet-5-5');
  if (provider === 'openai') return openai(modelId || 'gpt-5.5');
  throw new Error(`MODEL_PROVIDER must be "openai" or "anthropic", not "${provider}".`);
}
