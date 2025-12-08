-- Grant permissions to database user
-- Replace 'your_username' with the username from your DATABASE_URL
-- Or run this as the database owner/superuser

-- Grant permissions on all tables
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO CURRENT_USER;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO CURRENT_USER;

-- Grant permissions on specific tables (if CURRENT_USER doesn't work, use your username)
-- GRANT SELECT, INSERT, UPDATE, DELETE ON users, games, ship_placements, moves, user_stats TO your_username;
-- GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO your_username;

-- For future tables
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO CURRENT_USER;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO CURRENT_USER;

