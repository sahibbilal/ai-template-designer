import * as http from 'http';

const ANALYSIS_PROMPT = `You are a precise UI design analyst. Describe ONLY what is visible in this screenshot. Do not add or assume anything that is not in the image.

CRITICAL: List EVERY section/block you see from top to bottom. If there is no header or navbar in the image, do NOT list one. If the page has 5 sections, list all 5. Describe exactly what you see.

Output ONLY this structure (exact values where possible):

1. DIMENSIONS: Overall width/height feel (centered max-width, full-bleed, etc.)

2. SECTIONS (top to bottom – list every visible section in order; do not skip any):
- For each: name (only if clearly a header/nav/hero/features/footer etc.; otherwise "section 1", "section 2"), background (hex), padding (px), content width

3. LAYOUT: flex or grid; columns; gaps (px); alignment

4. COLORS (hex): backgrounds, text, buttons, borders

5. TYPOGRAPHY: font, H1/H2/body sizes (px), weights

6. COMPONENTS: buttons, cards, inputs – sizes and styles

7. SPACING: gaps and padding (px)

Be specific. Describe the ENTIRE page. No code.`;

const GENERATION_PROMPT = `You are an expert front-end developer. Reproduce the reference image as closely as possible.

You receive: (1) a design description and (2) the reference image. Use BOTH.

CRITICAL RULES:
- Create ONLY what is in the description and in the image. Do NOT add a header, navbar, or footer if the description or image does not include one.
- Include EVERY section listed in the description, in the same order (top to bottom). If the description has 5 sections, output 5 sections – no more, no less.
- Match the reference image: same structure, colors (exact hex from description), spacing, typography.
- Use semantic HTML (header, main, section, nav, footer only when they appear in the description) and one <style> block with vanilla CSS. Use CSS Grid and Flexbox. No Tailwind, no external files.
- Output ONLY the complete HTML: <!DOCTYPE html>, <html>, <head> with <style>, <body> with all sections. No markdown, no code fence, no explanation.`;

export interface OllamaOptions {
  baseUrl: string;
  model: string;
}

const CANDIDATE_BASE_URLS = [
  'http://127.0.0.1:11434',
  'http://localhost:11434',
  'http://host.docker.internal:11434',
];

function getOllamaUrl(baseUrl: string, path: string): string {
  const base = baseUrl.replace(/\/$/, '');
  return `${base}${path}`;
}

function toBase64(dataUrl: string): string {
  const i = dataUrl.indexOf(',');
  return i >= 0 ? dataUrl.slice(i + 1) : dataUrl;
}

function getUnderlyingError(err: unknown): string {
  if (err instanceof Error) {
    const code = (err as NodeJS.ErrnoException).code;
    return code ? `${err.message} (${code})` : err.message;
  }
  return String(err);
}

function wrapFetchError(url: string, err: unknown): Error {
  const detail = getUnderlyingError(err);
  return new Error(
    `Could not connect to Ollama at ${url}. ${detail} Make sure Ollama is running (e.g. start the Ollama app or run "ollama serve").`
  );
}

/** Try a lightweight GET to baseUrl using Node http; returns true if reachable. */
function canReachOllama(baseUrl: string, timeoutMs: number = 8000): Promise<boolean> {
  return new Promise((resolve) => {
    let u: URL;
    try {
      u = new URL(baseUrl);
    } catch {
      resolve(false);
      return;
    }
    if (u.protocol !== 'http:') {
      resolve(false);
      return;
    }
    const path = (u.pathname === '/' ? '' : u.pathname) + '/api/tags';
    const opts: http.RequestOptions = {
      hostname: u.hostname,
      port: u.port || '11434',
      path: path || '/api/tags',
      method: 'GET',
      timeout: timeoutMs,
    };
    const req = http.request(opts, (res) => {
      resolve(res.statusCode === 200);
    });
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
    req.end();
  });
}

/** Resolve the first Ollama base URL that responds. Prefer configured url first. */
async function resolveOllamaBaseUrl(configuredUrl: string): Promise<string> {
  const normalized = configuredUrl.replace(/\/$/, '') || 'http://localhost:11434';
  const toTry = [normalized];
  for (const candidate of CANDIDATE_BASE_URLS) {
    if (toTry.indexOf(candidate) === -1) toTry.push(candidate);
  }
  for (const base of toTry) {
    if (await canReachOllama(base)) return base;
  }
  throw new Error(
    `Ollama not reachable at any of: ${toTry.join(', ')}. Is Ollama running? Try: ollama serve`
  );
}

export async function analyzeWithVision(
  imageBase64: string,
  options: OllamaOptions,
  onChunk?: (text: string) => void
): Promise<string> {
  const baseUrl = await resolveOllamaBaseUrl(options.baseUrl);
  const url = getOllamaUrl(baseUrl, '/api/generate');
  const body = {
    model: options.model,
    prompt: ANALYSIS_PROMPT,
    stream: true,
    images: [toBase64(imageBase64)],
  };

  const controller = new AbortController();
  const timeoutMs = 120000;
  const t = setTimeout(() => controller.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    clearTimeout(t);
  } catch (err) {
    clearTimeout(t);
    throw wrapFetchError(url, err);
  }

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Ollama error ${res.status}: ${err}`);
  }

  const reader = res.body?.getReader();
  if (!reader) throw new Error('No response body');

  const decoder = new TextDecoder();
  let full = '';
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';
    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const obj = JSON.parse(line);
        const token = obj.response ?? '';
        full += token;
        onChunk?.(token);
      } catch {
        // skip non-json lines
      }
    }
  }
  if (buffer) {
    try {
      const obj = JSON.parse(buffer);
      const token = obj.response ?? '';
      full += token;
      onChunk?.(token);
    } catch {
      //
    }
  }
  return full;
}

export async function generateCode(
  analysis: string,
  imageBase64: string,
  options: OllamaOptions,
  onChunk?: (text: string) => void
): Promise<string> {
  const baseUrl = await resolveOllamaBaseUrl(options.baseUrl);
  const url = getOllamaUrl(baseUrl, '/api/generate');
  const prompt = `${GENERATION_PROMPT}\n\nDesign description:\n${analysis}`;
  const body = {
    model: options.model,
    prompt,
    stream: true,
    images: [toBase64(imageBase64)],
  };

  const controller = new AbortController();
  const timeoutMs = 120000;
  const t = setTimeout(() => controller.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    clearTimeout(t);
  } catch (err) {
    clearTimeout(t);
    throw wrapFetchError(url, err);
  }

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Ollama error ${res.status}: ${err}`);
  }

  const reader = res.body?.getReader();
  if (!reader) throw new Error('No response body');

  const decoder = new TextDecoder();
  let full = '';
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';
    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const obj = JSON.parse(line);
        const token = obj.response ?? '';
        full += token;
        onChunk?.(token);
      } catch {
        //
      }
    }
  }
  if (buffer) {
    try {
      const obj = JSON.parse(buffer);
      const token = obj.response ?? '';
      full += token;
      onChunk?.(token);
    } catch {
      //
    }
  }
  return full;
}
