-- Fix moves table unique constraint to include player_type
-- This allows both players to shoot the same coordinates (at different boards)
-- while preventing the same player from shooting the same position twice

-- Drop the old constraint
ALTER TABLE moves DROP CONSTRAINT IF EXISTS moves_game_id_row_col_key;

-- Add the new constraint with player_type
ALTER TABLE moves ADD CONSTRAINT moves_game_id_player_type_row_col_key UNIQUE(game_id, player_type, row, col);

