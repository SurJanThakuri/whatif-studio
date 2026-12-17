import { Injectable } from '@nestjs/common';

export interface AiCompletionRequest {
  system: string;
  user: string;
  signal: AbortSignal;
}

/**
 * Provider-independent seam. Implementations return the model's raw text (expected to be JSON);
 * everything they return is untrusted and validated by AiService.
 */
export interface AiProvider {
  complete(req: AiCompletionRequest): Promise<string>;
}
export const AI_PROVIDER = Symbol('AI_PROVIDER');

export class AiProviderError extends Error {
  constructor(
    readonly kind: 'timeout' | 'unavailable',
    message: string,
  ) {
    super(message);
  }
}

const MAX_RESPONSE_BYTES = 256 * 1024;

/** Default provider: calls nothing, ever. */
@Injectable()
export class DisabledAiProvider implements AiProvider {
  complete(): Promise<string> {
    return Promise.reject(new AiProviderError('unavailable', 'AI is disabled'));
  }
}

export interface OpenAiCompatibleConfig {
  baseUrl: string;
  model: string;
  apiKey?: string;
}

/** Any server speaking the OpenAI chat-completions format (hosted, or a local model). */
export class OpenAiCompatibleProvider implements AiProvider {
  constructor(private readonly cfg: OpenAiCompatibleConfig) {}

  async complete({ system, user, signal }: AiCompletionRequest): Promise<string> {
    const url = `${this.cfg.baseUrl.replace(/\/+$/, '')}/chat/completions`;
    let res: Response;
    try {
      res = await fetch(url, {
        method: 'POST',
        signal,
        redirect: 'error',
        headers: {
          'content-type': 'application/json',
          ...(this.cfg.apiKey ? { authorization: `Bearer ${this.cfg.apiKey}` } : {}),
        },
        body: JSON.stringify({
          model: this.cfg.model,
          temperature: 0,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: user },
          ],
        }),
      });
    } catch (e) {
      if (signal.aborted || (e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError'))) {
        throw new AiProviderError('timeout', 'The AI provider did not answer in time');
      }
      throw new AiProviderError('unavailable', 'The AI provider could not be reached');
    }
    if (!res.ok) throw new AiProviderError('unavailable', `The AI provider answered ${res.status}`);
    let raw: string;
    try {
      raw = await res.text();
    } catch {
      throw new AiProviderError(
        signal.aborted ? 'timeout' : 'unavailable',
        'The AI provider response failed',
      );
    }
    if (raw.length > MAX_RESPONSE_BYTES)
      throw new AiProviderError('unavailable', 'The AI response was too large');
    try {
      const body = JSON.parse(raw) as { choices?: Array<{ message?: { content?: unknown } }> };
      const content = body.choices?.[0]?.message?.content;
      if (typeof content !== 'string') throw new Error('no content');
      return content;
    } catch {
      throw new AiProviderError('unavailable', 'The AI provider answered in an unexpected format');
    }
  }
}
