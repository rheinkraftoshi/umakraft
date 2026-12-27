// Custom fetch implementation for @libsql/client remote (Hrana HTTP) requests.
// Render's global fetch/undici has been failing with only "fetch failed", so we
// use node:http(s) directly with forced IPv4, a timeout, and detailed errors.

import http from 'node:http';
import https from 'node:https';

export interface TursoFetchOptions {
  timeoutMs?: number;
}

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

function toNodeHeaders(headers: Headers): Record<string, string | string[]> {
  const result: Record<string, string | string[]> = {};
  headers.forEach((value, key) => {
    const existing = result[key];
    if (existing === undefined) {
      result[key] = value;
    } else if (Array.isArray(existing)) {
      existing.push(value);
    } else {
      result[key] = [existing, value];
    }
  });
  return result;
}

function toResponseHeaders(headers: http.IncomingHttpHeaders): Headers {
  const result = new Headers();
  for (const [key, value] of Object.entries(headers)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) {
      for (const item of value) result.append(key, item);
    } else {
      result.append(key, value);
    }
  }
  return result;
}

async function requestOnce(
  request: Request,
  url: URL,
  timeoutMs: number,
): Promise<Response> {
  const method = request.method.toUpperCase();
  const hasBody = method !== 'GET' && method !== 'HEAD';
  const body = hasBody ? Buffer.from(await request.arrayBuffer()) : undefined;
  const transport = url.protocol === 'https:' ? https : http;

  const response = await new Promise<{
    statusCode: number;
    statusMessage: string;
    headers: http.IncomingHttpHeaders;
    body: Buffer;
  }>((resolve, reject) => {
    const req = transport.request(
      url,
      {
        method,
        family: 4,
        headers: toNodeHeaders(request.headers),
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer | string) => {
          chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
        });
        res.on('end', () => {
          resolve({
            statusCode: res.statusCode ?? 0,
            statusMessage: res.statusMessage ?? '',
            headers: res.headers,
            body: Buffer.concat(chunks),
          });
        });
        res.on('error', reject);
        res.on('aborted', () => {
          reject(new Error('response aborted by remote server'));
        });
      },
    );

    const timer = setTimeout(() => {
      req.destroy(
        Object.assign(
          new Error(`request timed out after ${timeoutMs}ms`),
          { code: 'ETIMEDOUT' },
        ),
      );
    }, timeoutMs);

    req.on('error', reject);
    req.on('close', () => clearTimeout(timer));
    req.on('timeout', () => {
      req.destroy(
        Object.assign(
          new Error(`request timed out after ${timeoutMs}ms`),
          { code: 'ETIMEDOUT' },
        ),
      );
    });

    if (request.signal) {
      if (request.signal.aborted) {
        req.destroy(
          Object.assign(new Error('request aborted'), { code: 'ABORT_ERR' }),
        );
        return;
      }
      request.signal.addEventListener(
        'abort',
        () => {
          req.destroy(
            Object.assign(new Error('request aborted'), { code: 'ABORT_ERR' }),
          );
        },
        { once: true },
      );
    }

    if (body) {
      req.end(body);
    } else {
      req.end();
    }
  });

  if (response.statusCode < 200 || response.statusCode > 599) {
    throw new Error(`invalid HTTP status ${response.statusCode}`);
  }

  return new Response(response.body.length > 0 ? response.body : null, {
    status: response.statusCode,
    statusText: response.statusMessage,
    headers: toResponseHeaders(response.headers),
  });
}

/**
 * Fetch-compatible function passed to `@libsql/client` via `createClient({ fetch })`.
 * Supports the global `Request` inputs used by the Hrana HTTP client.
 */
export async function tursoFetch(
  input: Request,
  options: TursoFetchOptions = {},
): Promise<Response> {
  const timeoutMs = options.timeoutMs ?? 15_000;
  const url = new URL(input.url);

  try {
    return await requestOnce(input, url, timeoutMs);
  } catch (err) {
    const wrapped = new Error(
      `Turso request to ${url.host} failed: ${describeError(err)}`,
    );
    (wrapped as Error & { cause?: unknown }).cause = err;
    throw wrapped;
  }
}
