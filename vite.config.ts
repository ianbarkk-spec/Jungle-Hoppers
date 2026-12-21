import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { defineConfig } from 'vitest/config';
import type { Plugin } from 'vite';

/** after the build, give the service worker the list of files to keep and a name that changes with every build */
function serviceWorkerFiles(): Plugin {
  return {
    name: 'jungle-hoppers-sw',
    apply: 'build',
    closeBundle() {
      const dist = join(process.cwd(), 'dist');
      const files: string[] = [];
      const walk = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else files.push(p); } };
      walk(dist);
      const hash = createHash('sha1');
      const list = files.filter(f => !f.endsWith('sw.js')).sort().map(f => { hash.update(readFileSync(f)); return './' + relative(dist, f).split('\\').join('/'); });
      list.push('./');
      const sw = readFileSync(join(dist, 'sw.js'), 'utf8')
        .replaceAll('__BUILD__', hash.digest('hex').slice(0, 12))
        .replaceAll('__FILES__', JSON.stringify(list.map(f => f === './index.html' ? './index.html' : f)));
      writeFileSync(join(dist, 'sw.js'), sw);
    },
  };
}

export default defineConfig({
  base: './',
  define: { __BUILD__: JSON.stringify(new Date().toISOString().slice(5, 16).replace('T', ' ')) },
  build: { target: 'es2020', chunkSizeWarningLimit: 1500 },
  plugins: [serviceWorkerFiles()],
  test: { include: ['src/**/*.test.ts', 'tools/**/*.test.ts'], environment: 'node' },
});
