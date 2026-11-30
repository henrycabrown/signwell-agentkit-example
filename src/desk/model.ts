import { anthropic } from '@ai-sdk/anthropic';
import { createOpenAI, openai } from '@ai-sdk/openai';
import type { LanguageModel } from 'ai';

/**
 * OpenAI by default. MODEL_PROVIDER=anthropic uses Claude; MODEL_PROVIDER=zai uses Z.ai's GLM models
 * through its OpenAI-compatible Chat Completions API. MODEL overrides the model ID.
 */
export function deskModel(): LanguageModel {
  const provider = process.env.MODEL_PROVIDER || 'openai';
  const modelId = process.env.MODEL;
  if (provider === 'anthropic') return anthropic(modelId || 'claude-sonnet-5-5');
  if (provider === 'openai') return openai(modelId || 'gpt-5.5');
  if (provider === 'zai') {
    const apiKey = process.env.ZAI_API_KEY;
    if (!apiKey) throw new Error('MODEL_PROVIDER=zai needs ZAI_API_KEY.');
    const zai = createOpenAI({
      apiKey,
      // Pay-as-you-go endpoint. A GLM Coding Plan key uses https://api.z.ai/api/coding/paas/v4 instead.
      baseURL: process.env.ZAI_BASE_URL || 'https://api.z.ai/api/paas/v4',
    });
    return zai.chat(modelId || 'glm-5.3');
  }
  throw new Error(`MODEL_PROVIDER must be "openai", "anthropic" or "zai", not "${provider}".`);
}
