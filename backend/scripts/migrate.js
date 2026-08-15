// Applies the database schema against DATABASE_URL. Safe to run on every
// deploy: table/index creation uses IF NOT EXISTS, triggers are dropped and
// recreated, and the moves unique-constraint fix only runs if not already
// applied. The SQL is embedded here (rather than read from database/migrations)
// because that directory lives outside the backend/ Docker build context.
const { Client } = require('pg');

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(255) UNIQUE NOT NULL,
    name VARCHAR(255) NOT NULL,
    google_id VARCHAR(255) UNIQUE,
    avatar_url TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS games (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    ai_opponent BOOLEAN DEFAULT true,
    status VARCHAR(50) DEFAULT 'waiting' CHECK (status IN ('waiting', 'placing_ships', 'in_progress', 'finished')),
    winner_id UUID REFERENCES users(id),
    user_ships_sunk INTEGER DEFAULT 0,
    ai_ships_sunk INTEGER DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    finished_at TIMESTAMP
);

CREATE TABLE IF NOT EXISTS ship_placements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    game_id UUID NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    player_type VARCHAR(10) NOT NULL CHECK (player_type IN ('user', 'ai')),
    ship_type VARCHAR(20) NOT NULL CHECK (ship_type IN ('carrier', 'battleship', 'cruiser', 'submarine', 'destroyer')),
    positions JSONB NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS moves (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    game_id UUID NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    player_type VARCHAR(10) NOT NULL CHECK (player_type IN ('user', 'ai')),
    row INTEGER NOT NULL CHECK (row >= 0 AND row < 10),
    col INTEGER NOT NULL CHECK (col >= 0 AND col < 10),
    hit BOOLEAN NOT NULL,
    ship_sunk VARCHAR(20) CHECK (ship_sunk IN ('carrier', 'battleship', 'cruiser', 'submarine', 'destroyer')),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(game_id, row, col)
);

CREATE TABLE IF NOT EXISTS user_stats (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    total_games INTEGER DEFAULT 0,
    wins INTEGER DEFAULT 0,
    losses INTEGER DEFAULT 0,
    win_rate DECIMAL(5, 2) DEFAULT 0.00,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_games_user_id ON games(user_id);
CREATE INDEX IF NOT EXISTS idx_games_status ON games(status);
CREATE INDEX IF NOT EXISTS idx_ship_placements_game_id ON ship_placements(game_id);
CREATE INDEX IF NOT EXISTS idx_moves_game_id ON moves(game_id);
CREATE INDEX IF NOT EXISTS idx_moves_game_player ON moves(game_id, player_type);
CREATE INDEX IF NOT EXISTS idx_users_google_id ON users(google_id);
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);

CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ language 'plpgsql';

DROP TRIGGER IF EXISTS update_users_updated_at ON users;
CREATE TRIGGER update_users_updated_at BEFORE UPDATE ON users
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_user_stats_updated_at ON user_stats;
CREATE TRIGGER update_user_stats_updated_at BEFORE UPDATE ON user_stats
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
`;

async function main() {
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();

  try {
    await client.query(SCHEMA_SQL);
    console.log('Schema applied (or already present).');

    const { rows } = await client.query(`
      SELECT 1 FROM pg_constraint WHERE conname = 'moves_game_id_player_type_row_col_key'
    `);
    if (rows.length === 0) {
      await client.query('ALTER TABLE moves DROP CONSTRAINT IF EXISTS moves_game_id_row_col_key');
      await client.query(
        'ALTER TABLE moves ADD CONSTRAINT moves_game_id_player_type_row_col_key UNIQUE(game_id, player_type, row, col)',
      );
      console.log('Moves unique-constraint fix applied.');
    } else {
      console.log('Moves unique-constraint fix already applied, skipping.');
    }
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error('Migration failed:', error);
  process.exit(1);
});
