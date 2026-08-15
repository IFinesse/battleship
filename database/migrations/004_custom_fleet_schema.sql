-- Configurable board size + custom drag-and-drop fleet.
-- NOTE: backend/scripts/migrate.js is the schema mechanism actually run at
-- deploy time (see its header comment); this file mirrors those statements
-- for documentation/history parity with the other numbered migrations.

-- games: board size + fleet composition, set at game creation.
ALTER TABLE games ADD COLUMN IF NOT EXISTS board_size INTEGER NOT NULL DEFAULT 10;
ALTER TABLE games ADD COLUMN IF NOT EXISTS fleet JSONB;

-- Backfill pre-existing rows with the legacy 10x10 / classic-5-ships setup
-- so old games remain loadable.
UPDATE games SET fleet = '[
  {"figureId":"carrier","count":1},{"figureId":"battleship","count":1},
  {"figureId":"cruiser","count":1},{"figureId":"submarine","count":1},
  {"figureId":"destroyer","count":1}
]'::jsonb
WHERE fleet IS NULL;

ALTER TABLE games ALTER COLUMN fleet SET DEFAULT '[]';
ALTER TABLE games ALTER COLUMN fleet SET NOT NULL;

-- ship_placements: ship_type (closed 5-value enum) -> figure_id (open catalog id).
ALTER TABLE ship_placements DROP CONSTRAINT IF EXISTS ship_placements_ship_type_check;
ALTER TABLE ship_placements RENAME COLUMN ship_type TO figure_id;
ALTER TABLE ship_placements ALTER COLUMN figure_id TYPE VARCHAR(64);

-- moves: ship_sunk -> figure_sunk, and row/col bounds move to the app layer
-- since boards are no longer always 10x10.
ALTER TABLE moves DROP CONSTRAINT IF EXISTS moves_ship_sunk_check;
ALTER TABLE moves RENAME COLUMN ship_sunk TO figure_sunk;
ALTER TABLE moves ALTER COLUMN figure_sunk TYPE VARCHAR(64);
ALTER TABLE moves DROP CONSTRAINT IF EXISTS moves_row_check;
ALTER TABLE moves DROP CONSTRAINT IF EXISTS moves_col_check;
