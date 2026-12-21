#!/usr/bin/env node
'use strict';

const path = require('path');
const fs = require('fs');
const os = require('os');

const dataDir = process.platform === 'darwin'
  ? path.join(os.homedir(), 'Library', 'Application Support', 'OpenWood')
  : path.join(os.homedir(), 'AppData', 'Roaming', 'OpenWood');

process.on('uncaughtException', (err) => {
  try {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.appendFileSync(path.join(dataDir, 'crash.log'), `[${new Date().toISOString()}] ${err.stack}\n`);
  } catch {}
  process.exit(1);
});
process.on('unhandledRejection', (reason) => {
  try {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.appendFileSync(path.join(dataDir, 'crash.log'), `[${new Date().toISOString()}] REJECTION: ${reason}\n`);
  } catch {}
  process.exit(1);
});
const http = require('http');
const { spawn, execSync } = require('child_process');

// ── Config ────────────────────────────────────────────────────────────────
const PORT = 3000;
const base = typeof process.pkg !== 'undefined'
  ? path.dirname(process.execPath)
  : path.resolve(__dirname, 'build');

const isWin = process.platform === 'win32';
const nodeBin      = path.join(base, isWin ? 'node.exe' : 'node');
const backendCjs   = path.join(base, 'backend', 'index.cjs');
const frontendDist = path.join(base, 'frontend', 'dist');
const freecadExe   = path.join(base, 'freecad-bin', 'bin', isWin ? 'FreeCAD.exe' : 'FreeCAD');
const freecadCmdExe = path.join(base, 'freecad-bin', 'bin', isWin ? 'FreeCADCmd.exe' : 'freecadcmd');

// ── Logging ───────────────────────────────────────────────────────────────
const logPath = path.join(dataDir, 'openwood.log');
function log(...args) {
  const line = `[${new Date().toISOString()}] ${args.join(' ')}\n`;
  try { process.stdout.write(line); } catch {}
  try {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.appendFileSync(logPath, line);
  } catch {}
}

// ── Kill port ────────────────────────────────────────────────────────────
function killPort(port) {
  try {
    if (process.platform === 'win32') {
      execSync(
        `powershell -Command "Get-NetTCPConnection -LocalPort ${port} -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }"`,
        { timeout: 5000, stdio: 'ignore' }
      );
    } else {
      execSync(`lsof -ti tcp:${port} -sTCP:LISTEN | xargs kill`, { timeout: 5000, stdio: 'ignore' });
    }
  } catch {}
}

// ── Wait for backend ──────────────────────────────────────────────────────
function waitReady(port, maxMs) {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    (function check() {
      const req = http.get(`http://127.0.0.1:${port}/api/health`, (res) => {
        if (res.statusCode < 500) { resolve(); return; }
        schedule();
      });
      req.setTimeout(1000);
      req.on('error', schedule);
      req.end();
      function schedule() {
        if (Date.now() - start > maxMs) reject(new Error(`backend timeout after ${maxMs}ms`));
        else setTimeout(check, 700);
      }
    })();
  });
}

// ── Open browser ─────────────────────────────────────────────────────────
function openBrowser(url) {
  try {
    if (process.platform === 'win32') {
      const opened = ['msedge', 'chrome', 'chromium'].some((browser) => {
        try { execSync(`start "" "${browser}" "--app=${url}" "--start-fullscreen"`, { stdio: 'ignore' }); return true; }
        catch { return false; }
      });
      if (!opened) execSync(`start "" "${url}"`, { stdio: 'ignore' });
    } else if (process.platform === 'darwin') {
      execSync(`open "${url}"`, { stdio: 'ignore' });
    } else {
      execSync(`xdg-open "${url}"`, { stdio: 'ignore' });
    }
  } catch {}
}

// ── Check if already running ──────────────────────────────────────────────
function isAlreadyRunning(port) {
  return new Promise((resolve) => {
    const req = http.get(`http://127.0.0.1:${port}/api/health`, (res) => {
      resolve(res.statusCode < 500);
    });
    req.setTimeout(1500);
    req.on('error', () => resolve(false));
    req.end();
  });
}

// ── Main ──────────────────────────────────────────────────────────────────
async function main() {
  log('=== OpenWood starting ===');

  if (await isAlreadyRunning(PORT)) {
    log('Backend already running — opening browser');
    openBrowser(`http://localhost:${PORT}`);
    return;
  }

  if (!fs.existsSync(nodeBin)) { log('ERROR: node runtime not found at', nodeBin); return; }
  if (!fs.existsSync(backendCjs)) { log('ERROR: backend/index.cjs not found at', backendCjs); return; }

  log('Freeing port', PORT);
  killPort(PORT);

  log('Spawning backend...');
  const child = spawn(nodeBin, [backendCjs], {
    env: {
      ...process.env,
      PORT: String(PORT),
      FRONTEND_DIST: frontendDist,
      APP_DATA_DIR: dataDir,
      ...(fs.existsSync(freecadExe) ? {
        FREECAD_EXE: freecadExe,
        FREECAD_CMD_EXE: freecadCmdExe,
      } : {}),
    },
    detached: false,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  child.stdout.on('data', (d) => log('[b]', d.toString().trimEnd()));
  child.stderr.on('data', (d) => log('[b]', d.toString().trimEnd()));
  child.on('error', (e) => log('spawn error:', e.message));
  child.on('exit', (code) => log('backend exited, code', code));

  try {
    await waitReady(PORT, 20000);
    log('Backend ready — opening browser');
    openBrowser(`http://localhost:${PORT}`);
  } catch (err) {
    log('ERROR:', err.message);
  }
}

main().catch((err) => log('FATAL:', err.message));
