# Setup Instructions

## Prerequisites

- Node.js 18+ installed
- PostgreSQL 14+ installed and running
- Google Cloud Console account (for OAuth)

## Local Development Setup

### 1. Database Setup

Create a PostgreSQL database:

```bash
createdb battleship
```

Run the migration:

```bash
psql battleship -f database/migrations/001_initial_schema.sql
```

Grant permissions to your database user. You need to run this as the database owner (usually your macOS username):

```bash
# Replace 'your_macos_username' with your actual macOS username and 'db_user' with the username from DATABASE_URL
psql -U your_macos_username -d battleship -c "GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO db_user;"
psql -U your_macos_username -d battleship -c "GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO db_user;"
psql -U your_macos_username -d battleship -c "ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO db_user;"
psql -U your_macos_username -d battleship -c "ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO db_user;"
```

**Note:**

- To find the database owner: `psql -U db_user -d battleship -c "SELECT tableowner FROM pg_tables WHERE schemaname = 'public' LIMIT 1;"`
- To find your database username: check your `DATABASE_URL` in the backend `.env` file. The format is `postgresql://username:password@host:port/database`.

### 2. Backend Setup

```bash
cd backend
npm install
```

Create a `.env` file:

```env
DATABASE_URL=postgresql://user:password@localhost:5432/battleship
JWT_SECRET=your-secret-key-change-in-production
GOOGLE_CLIENT_ID=your-google-client-id
GOOGLE_CLIENT_SECRET=your-google-client-secret
GOOGLE_CALLBACK_URL=http://localhost:3001/auth/google/callback
FRONTEND_URL=http://localhost:3000
PORT=3001
NODE_ENV=development
```

Start the backend:

```bash
npm run start:dev
```

### 3. Frontend Setup

```bash
cd frontend
npm install
```

Create a `.env.local` file:

```env
NEXT_PUBLIC_API_URL=http://localhost:3001
```

Start the frontend:

```bash
npm run dev
```

### 4. Google OAuth Setup

1. Go to [Google Cloud Console](https://console.cloud.google.com)
2. Create a new project
3. Enable Google+ API
4. Go to "Credentials" → "Create Credentials" → "OAuth 2.0 Client ID"
5. Set application type to "Web application"
6. Add authorized redirect URI: `http://localhost:3001/auth/google/callback`
7. Copy the Client ID and Client Secret to your backend `.env` file

## Running the Application

1. Start PostgreSQL
2. Start the backend: `cd backend && npm run start:dev`
3. Start the frontend: `cd frontend && npm run dev`
4. Open http://localhost:3000 in your browser
5. Click "Continue with Google" to log in
6. Start playing!

## Project Structure

```
.
├── backend/              # NestJS backend
│   ├── src/
│   │   ├── auth/        # Authentication module
│   │   ├── users/        # Users module
│   │   ├── games/        # Games module
│   │   ├── leaderboard/  # Leaderboard module
│   │   └── ...
│   └── ...
├── frontend/            # Next.js frontend
│   ├── app/             # Next.js app router pages
│   ├── components/      # React components
│   ├── contexts/        # React contexts
│   └── lib/             # Utilities
└── database/            # Database migrations
    └── migrations/
```

## Features

- ✅ Google OAuth authentication
- ✅ Single-player vs AI
- ✅ Real-time game updates via WebSocket
- ✅ Ship placement with validation
- ✅ Turn-based gameplay
- ✅ Game result tracking
- ✅ Leaderboard with statistics
- ✅ Minimalistic, elegant UI

## Troubleshooting

### Database Connection Issues

- Make sure PostgreSQL is running
- Check DATABASE_URL in backend `.env`
- Verify database exists and migrations are run
- **If you see "permission denied for table users"**: Run the permissions grant commands from step 1 above, or ensure the user in your DATABASE_URL is the database owner

### OAuth Issues

- Verify Google OAuth credentials in backend `.env`
- Check redirect URI matches exactly in Google Console
- Ensure FRONTEND_URL is set correctly

### CORS Issues

- Make sure FRONTEND_URL in backend `.env` matches your frontend URL
- Check that CORS is enabled in `backend/src/main.ts`
