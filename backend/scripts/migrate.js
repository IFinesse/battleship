// Applies the SQL migrations in database/migrations against DATABASE_URL.
// Safe to run on every deploy: 001 uses CREATE TABLE IF NOT EXISTS, and the
// constraint fix in 003 is only applied if it isn't already in place.
const { Client } = require('pg');
const fs = require('fs');
const path = require('path');

async function main() {
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();

  try {
    const schemaPath = path.join(__dirname, '../../database/migrations/001_initial_schema.sql');
    await client.query(fs.readFileSync(schemaPath, 'utf8'));
    console.log('Migration 001 applied (or already present).');

    const { rows } = await client.query(`
      SELECT 1 FROM pg_constraint WHERE conname = 'moves_game_id_player_type_row_col_key'
    `);
    if (rows.length === 0) {
      await client.query('ALTER TABLE moves DROP CONSTRAINT IF EXISTS moves_game_id_row_col_key');
      await client.query(
        'ALTER TABLE moves ADD CONSTRAINT moves_game_id_player_type_row_col_key UNIQUE(game_id, player_type, row, col)',
      );
      console.log('Migration 003 applied.');
    } else {
      console.log('Migration 003 already applied, skipping.');
    }
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error('Migration failed:', error);
  process.exit(1);
});
