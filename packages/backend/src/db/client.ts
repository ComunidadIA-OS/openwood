import { mkdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import Database from "better-sqlite3";

const APP_NAME = process.env.APP_NAME || "HackathonCarpinteria";

function resolveDataDir(): string {
  if (process.env.APP_DATA_DIR) return process.env.APP_DATA_DIR;
  if (process.platform === "win32" && process.env.LOCALAPPDATA) {
    return join(process.env.LOCALAPPDATA, APP_NAME, "data");
  }
  return join(homedir(), `.${APP_NAME.toLowerCase()}`, "data");
}

export const DATA_DIR = resolveDataDir();
export const DB_PATH = join(DATA_DIR, "app.db");

for (const sub of ["", "imagen", "planos", "glb", "cad"]) {
  mkdirSync(join(DATA_DIR, sub), { recursive: true });
}

export const db = new Database(DB_PATH);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

const DB_DIR = dirname(fileURLToPath(import.meta.url));
db.exec(readFileSync(join(DB_DIR, "schema.sql"), "utf-8"));

function ensureColumns(table: string, cols: ReadonlyArray<readonly [string, string]>) {
  const existing = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
  const have = new Set(existing.map((c) => c.name));
  for (const [name, type] of cols) {
    if (!have.has(name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`);
  }
}

ensureColumns("presupuesto", [
  ["horas_mo", "REAL    DEFAULT 0"],
  ["tarifa_mo", "REAL    DEFAULT 0"],
  ["acabado", "REAL    DEFAULT 0"],
  ["transporte", "REAL    DEFAULT 0"],
  ["otro_nombre", "TEXT"],
  ["otro_valor", "REAL    DEFAULT 0"],
]);

ensureColumns("piezas", [
  ["tipo", "TEXT DEFAULT 'pieza'"],
  ["descripcion", "TEXT"],
]);

// Tabla singleton para el perfil del taller (ver TODO en schema.sql del instalador).
db.exec(`
  CREATE TABLE IF NOT EXISTS taller (
    id              INTEGER PRIMARY KEY CHECK (id = 1),
    nombre_personal TEXT    NOT NULL,
    nombre_empresa  TEXT    NOT NULL,
    telefono        TEXT    DEFAULT '',
    email           TEXT    DEFAULT '',
    direccion       TEXT    DEFAULT '',
    logo            TEXT    DEFAULT '',
    created_at      TEXT    DEFAULT CURRENT_TIMESTAMP,
    updated_at      TEXT    DEFAULT CURRENT_TIMESTAMP
  );
`);

const clientesCount = (db.prepare("SELECT COUNT(*) AS n FROM clientes").get() as { n: number }).n;
if (clientesCount === 0) {
  db.exec(readFileSync(join(DB_DIR, "seed.sql"), "utf-8"));
}
