// Small HTTPS JSON helper for uma.moe requests.
// Uses node:https with forced IPv4 (Render free instances may not route IPv6),
// a request timeout, one retry, and detailed network error causes.

import http from 'node:http';
import https from 'node:https';

export interface UmaMoeHttpOptions {
  timeoutMs?: number;
  retries?: number;
  retryDelayMs?: number;
}

class UmaMoeHttpStatusError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
    public readonly retryable: boolean,
  ) {
    super(message);
    this.name = 'UmaMoeHttpStatusError';
  }
}

class NonRetryableError extends Error {}

function describeError(error: unknown, depth = 0): string {
  if (!(error instanceof Error)) return String(error);
  const code = (error as NodeJS.ErrnoException).code;
  const message = `${error.message}${code && !error.message.includes(code) ? ` (${code})` : ''}`;
  const cause = (error as Error & { cause?: unknown }).cause;
  if (cause !== undefined && depth < 2) {
    return `${message}: ${describeError(cause, depth + 1)}`;
  }
  return message;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function requestOnce(
  url: URL,
  headers: Record<string, string>,
  timeoutMs: number,
): Promise<{ statusCode: number; body: string }> {
  const transport = url.protocol === 'https:' ? https : http;

  return new Promise((resolve, reject) => {
    const req = transport.request(
      url,
      {
        method: 'GET',
        family: 4,
        headers,
        timeout: timeoutMs,
      },
      (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk: string) => {
          body += chunk;
        });
        res.on('end', () => {
          resolve({ statusCode: res.statusCode ?? 0, body });
        });
        res.on('error', reject);
      },
    );

    req.on('timeout', () => {
      req.destroy(new Error(`Request timed out after ${timeoutMs}ms`));
    });
    req.on('error', reject);
    req.end();
  });
}

export async function fetchUmaMoeJson<T>(
  url: string,
  headers: Record<string, string>,
  options: UmaMoeHttpOptions = {},
): Promise<T> {
  const timeoutMs = options.timeoutMs ?? 12_000;
  const retries = Math.max(0, options.retries ?? 1);
  const retryDelayMs = options.retryDelayMs ?? 350;

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(url);
  } catch (err) {
    throw new Error(`invalid uma.moe URL: ${url} (${describeError(err)})`);
  }

  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const response = await requestOnce(parsedUrl, headers, timeoutMs);

      if (response.statusCode >= 200 && response.statusCode < 300) {
        try {
          return JSON.parse(response.body) as T;
        } catch (err) {
          throw new NonRetryableError(
            `uma.moe returned invalid JSON: ${describeError(err)}`,
          );
        }
      }

      const body = response.body ? `: ${response.body}` : '';
      const retryable = response.statusCode === 429 || response.statusCode >= 500;
      throw new UmaMoeHttpStatusError(
        `uma.moe circles HTTP ${response.statusCode}${body}`,
        response.statusCode,
        retryable,
      );
    } catch (err) {
      lastError = err;
      const retryable =
        err instanceof UmaMoeHttpStatusError
          ? err.retryable
          : !(err instanceof NonRetryableError);

      if (!retryable || attempt >= retries) {
        if (err instanceof UmaMoeHttpStatusError || err instanceof NonRetryableError) {
          throw err;
        }
        const attempts = attempt + 1;
        const suffix = attempts > 1 ? ` after ${attempts} attempts` : '';
        throw new Error(
          `uma.moe request failed${suffix}: ${describeError(lastError)}`,
        );
      }
    }

    await delay(retryDelayMs);
  }

  throw new Error(`uma.moe request failed: ${describeError(lastError)}`);
}
