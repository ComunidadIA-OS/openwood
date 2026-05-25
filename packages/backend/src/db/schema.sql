-- ============================================================
-- Hackathon carpinteria - Schema SQLite
-- BBDD: better-sqlite3
-- Activar al abrir conexion:
--   db.pragma('journal_mode = WAL');
--   db.pragma('foreign_keys = ON');
-- ============================================================

-- CLIENTES
CREATE TABLE IF NOT EXISTS clientes (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre      TEXT    NOT NULL,
  email       TEXT,
  telefono    TEXT,
  direccion   TEXT,
  created_at  TEXT    DEFAULT CURRENT_TIMESTAMP
);

-- PROYECTO
-- gemini_output: JSON crudo devuelto por Gemini (auditoria IA responsable, congelado).
-- analysis_notes: texto plano extraido del JSON para mostrar en UI.
-- unit: unidad de medida del JSON original (por defecto "mm").
CREATE TABLE IF NOT EXISTS proyecto (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  cliente_id      INTEGER NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
  nombre          TEXT    NOT NULL,
  descripcion     TEXT,
  estado          TEXT    DEFAULT 'abierto',     -- abierto / cerrado
  unit            TEXT    DEFAULT 'mm',
  gemini_output   TEXT,                          -- JSON completo de Gemini (congelado)
  analysis_notes  TEXT,
  created_at      TEXT    DEFAULT CURRENT_TIMESTAMP
);

-- PRESUPUESTO
CREATE TABLE IF NOT EXISTS presupuesto (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  cliente_id   INTEGER NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
  proyecto_id  INTEGER NOT NULL REFERENCES proyecto(id) ON DELETE CASCADE,
  total        REAL    NOT NULL DEFAULT 0,
  estado       TEXT    DEFAULT 'borrador',       -- borrador / enviado / aceptado / rechazado
  created_at   TEXT    DEFAULT CURRENT_TIMESTAMP
);

-- PIEZAS
-- Fuente de verdad para campos planos (editables por el carpintero).
-- features: JSON crudo del array "features" del JSON de Gemini (fillets, holes, angle_cuts...).
--           Lo consume FreeCAD, no se filtra desde SQL.
CREATE TABLE IF NOT EXISTS piezas (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre    TEXT,
  ancho     REAL    NOT NULL,                    -- length
  alto      REAL    NOT NULL,                    -- height
  grosor    REAL    NOT NULL,                    -- width
  radio     REAL    DEFAULT 0,
  material  TEXT    NOT NULL,
  precio    REAL    NOT NULL,
  features  TEXT                                 -- JSON
);

-- PLANOS  (1:N desde proyecto)
-- Sin "ruta": el archivo se localiza por convencion ({app}/data/planos/{id}.pdf).
CREATE TABLE IF NOT EXISTS planos (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  proyecto_id  INTEGER NOT NULL REFERENCES proyecto(id) ON DELETE CASCADE,
  created_at   TEXT    DEFAULT CURRENT_TIMESTAMP
);

-- IMAGEN
-- Sin "ruta": el archivo se localiza por convencion ({app}/data/imagen/{id}.{extension}).
CREATE TABLE IF NOT EXISTS imagen (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  proyecto_id  INTEGER NOT NULL REFERENCES proyecto(id) ON DELETE CASCADE,
  extension    TEXT    NOT NULL,                 -- jpg / png / webp ... (sin punto)
  created_at   TEXT    DEFAULT CURRENT_TIMESTAMP
);

-- GLB
-- Sin "ruta": el archivo se localiza por convencion ({app}/data/glb/{id}.glb).
CREATE TABLE IF NOT EXISTS glb (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  proyecto_id  INTEGER NOT NULL REFERENCES proyecto(id) ON DELETE CASCADE,
  created_at   TEXT    DEFAULT CURRENT_TIMESTAMP
);

-- CAD
-- Sin "ruta": el archivo se localiza por convencion ({app}/data/cad/{id}.FCStd).
CREATE TABLE IF NOT EXISTS cad (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  proyecto_id  INTEGER NOT NULL REFERENCES proyecto(id) ON DELETE CASCADE,
  created_at   TEXT    DEFAULT CURRENT_TIMESTAMP
);

-- N:M PROYECTO <-> PIEZAS
CREATE TABLE IF NOT EXISTS proyecto_piezas (
  proyecto_id  INTEGER NOT NULL REFERENCES proyecto(id) ON DELETE CASCADE,
  pieza_id     INTEGER NOT NULL REFERENCES piezas(id)   ON DELETE CASCADE,
  cantidad     INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (proyecto_id, pieza_id)
);

-- N:M PRESUPUESTO <-> PIEZAS
CREATE TABLE IF NOT EXISTS presupuesto_piezas (
  presupuesto_id  INTEGER NOT NULL REFERENCES presupuesto(id) ON DELETE CASCADE,
  pieza_id        INTEGER NOT NULL REFERENCES piezas(id)      ON DELETE CASCADE,
  cantidad        INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (presupuesto_id, pieza_id)
);
