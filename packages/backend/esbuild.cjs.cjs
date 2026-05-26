const { buildSync } = require('esbuild');

buildSync({
  entryPoints: ['src/index.ts'],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  external: ['better-sqlite3'],
  banner: {
    js: 'const __importMetaUrl = require("url").pathToFileURL(__filename).href;',
  },
  define: {
    'import.meta.url': '__importMetaUrl',
  },
  outfile: 'dist/index.cjs',
  logLevel: 'info',
});
