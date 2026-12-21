const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const root       = path.resolve(__dirname, '..');
const monorepo   = path.resolve(root, '..', '..');
const pkgs       = path.join(monorepo, 'packages');
const buildDir   = path.join(root, 'build');
const nodeModules = path.join(monorepo, 'node_modules');

function copyDir(src, dst, skipDirs = []) {
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (skipDirs.includes(entry.name)) continue;
    const s = path.join(src, entry.name);
    const d = path.join(dst, entry.name);
    if (entry.isDirectory()) copyDir(s, d, skipDirs);
    else fs.copyFileSync(s, d);
  }
}

// ── Clean ──────────────────────────────────────────────────────────────────
fs.rmSync(buildDir, { recursive: true, force: true });
fs.mkdirSync(buildDir, { recursive: true });

// ── 1. Frontend ────────────────────────────────────────────────────────────
console.log('\n[1/5] Building frontend...');
execSync('npm run build', { cwd: path.join(pkgs, 'frontend'), stdio: 'inherit' });
copyDir(path.join(pkgs, 'frontend', 'dist'), path.join(buildDir, 'frontend', 'dist'));
console.log('✓ frontend staged');

// ── 2. Backend (CJS) ───────────────────────────────────────────────────────
console.log('\n[2/5] Building backend (CJS)...');
execSync('node esbuild.cjs.cjs', { cwd: path.join(pkgs, 'backend'), stdio: 'inherit' });
const backendDst = path.join(buildDir, 'backend');
fs.mkdirSync(backendDst, { recursive: true });
fs.copyFileSync(path.join(pkgs, 'backend', 'dist', 'index.cjs'), path.join(backendDst, 'index.cjs'));
// Files read via import.meta.url at runtime (resolve to bundle dir)
fs.copyFileSync(path.join(pkgs, 'backend', 'src', 'db', 'schema.sql'), path.join(backendDst, 'schema.sql'));
fs.copyFileSync(path.join(pkgs, 'backend', 'src', 'db', 'seed.sql'),   path.join(backendDst, 'seed.sql'));
fs.copyFileSync(
  path.join(pkgs, 'backend', 'src', 'gemini', 'furniture_analysis_prompt.md'),
  path.join(backendDst, 'furniture_analysis_prompt.md')
);
// freecad_assets/ y freecad_lib/ — el codigo del backend los resuelve via
// import.meta.url como `../../freecad_assets` y `../../freecad_lib`. Con
// build/backend/index.cjs eso cae en build/freecad_assets y build/freecad_lib.
copyDir(
  path.join(pkgs, 'backend', 'freecad_assets'),
  path.join(buildDir, 'freecad_assets'),
);
copyDir(
  path.join(pkgs, 'backend', 'freecad_lib'),
  path.join(buildDir, 'freecad_lib'),
  ['__pycache__'],
);
console.log('✓ backend staged (incluye freecad_assets + freecad_lib)');

// ── 3. better-sqlite3 (native module + deps) ───────────────────────────────
console.log('\n[3/5] Staging better-sqlite3...');
const SQLITE_SKIP = ['__pycache__', '.git', 'src', 'deps', 'binding.gyp', 'README.md'];
for (const pkg of ['better-sqlite3', 'bindings', 'file-uri-to-path']) {
  const src = path.join(nodeModules, pkg);
  if (!fs.existsSync(src)) { console.warn('  WARN: not found:', pkg); continue; }
  copyDir(src, path.join(backendDst, 'node_modules', pkg), SQLITE_SKIP);
}
console.log('✓ better-sqlite3 staged');

// ── 4. node ────────────────────────────────────────────────────────────
console.log('\n[4/5] Staging node...');
const nodeSrc = process.execPath;
const nodeName = process.platform === 'win32' ? 'node.exe' : 'node';
fs.copyFileSync(nodeSrc, path.join(buildDir, nodeName));
console.log(`✓ ${nodeName} staged from`, nodeSrc);

// ── 5. freecad ─────────────────────────────────────────────────────────────
console.log('\n[5/5] Staging freecad...');
const freecadSrc = path.join(pkgs, 'freecad');
const freecadDst = path.join(buildDir, 'freecad');
const FREECAD_FILES = [
  'analizar_imagen.bat', 'generar_planos.bat', 'generar_glbs.bat',
  'analizar_imagen.sh', 'generar_planos.sh', 'generar_glbs.sh',
  'gemini_analyze.py', 'generate_drawings.py', 'generate_glbs.py', '.gemini_model',
];
const FREECAD_DIRS = ['freecad_generator', 'lib', 'prompts'];
const FREECAD_SKIP = ['__pycache__', '.backup_pre_normalize', '.claude', 'test_data', 'output'];

fs.mkdirSync(freecadDst, { recursive: true });
for (const f of FREECAD_FILES) {
  const s = path.join(freecadSrc, f);
  if (fs.existsSync(s)) fs.copyFileSync(s, path.join(freecadDst, f));
}
for (const d of FREECAD_DIRS) {
  const s = path.join(freecadSrc, d);
  if (fs.existsSync(s)) copyDir(s, path.join(freecadDst, d), FREECAD_SKIP);
}
console.log('✓ freecad staged');

// ── Icon ───────────────────────────────────────────────────────────────────
const icoSrc = path.join(root, 'assets', 'icon.ico');
if (fs.existsSync(icoSrc)) fs.copyFileSync(icoSrc, path.join(buildDir, 'icon.ico'));

// ── 6. FreeCAD portable ────────────────────────────────────────────────────
const freecadPortableSrc = path.join(root, 'assets', 'freecad-portable');
if (fs.existsSync(freecadPortableSrc)) {
  console.log('\n[6/6] Staging FreeCAD portable...');
  copyDir(freecadPortableSrc, path.join(buildDir, 'freecad-bin'));
  console.log('✓ freecad-bin staged');
} else {
  console.warn('\n[6/6] WARN: assets/freecad-portable/ not found — FreeCAD no estará bundleado');
}

console.log('\n✅ Staged at:', buildDir);
