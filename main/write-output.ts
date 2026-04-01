import * as fs from 'fs';
import * as path from 'path';

/** Extract HTML from model output (strip markdown code fence if present) */
export function extractHtml(raw: string): string {
  let out = raw.trim();
  const fence = /^```(?:html)?\s*\n?([\s\S]*?)```/im.exec(out);
  if (fence) out = fence[1].trim();
  if (!out.startsWith('<!')) {
    const start = out.indexOf('<!DOCTYPE');
    if (start >= 0) out = out.slice(start);
    else {
      const start2 = out.indexOf('<html');
      if (start2 >= 0) out = out.slice(start2);
    }
  }
  return out;
}

export function writeOutput(dir: string, html: string): { indexPath: string } {
  const resolved = path.resolve(dir);
  if (!fs.existsSync(resolved)) fs.mkdirSync(resolved, { recursive: true });
  const indexPath = path.join(resolved, 'index.html');
  fs.writeFileSync(indexPath, html, 'utf-8');
  return { indexPath };
}
