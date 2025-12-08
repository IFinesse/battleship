# Deployment Guide

## Frontend (Vercel)

1. Push your code to GitHub
2. Go to [Vercel](https://vercel.com) and import your repository
3. Set the root directory to `frontend`
4. Add environment variable:
   - `NEXT_PUBLIC_API_URL`: Your backend API URL (e.g., `https://your-backend.railway.app`)

## Backend (Railway)

1. Go to [Railway](https://railway.app) and create a new project
2. Add a PostgreSQL database
3. Add a new service from GitHub repository
4. Set the root directory to `backend`
5. Add environment variables:
   - `DATABASE_URL`: From your PostgreSQL service
   - `JWT_SECRET`: A random secret string
   - `GOOGLE_CLIENT_ID`: From Google Cloud Console
   - `GOOGLE_CLIENT_SECRET`: From Google Cloud Console
   - `GOOGLE_CALLBACK_URL`: `https://your-backend.railway.app/auth/google/callback`
   - `FRONTEND_URL`: Your Vercel frontend URL
   - `PORT`: `3001`
   - `NODE_ENV`: `production`

6. Run database migrations:
   - Connect to your PostgreSQL database
   - Run the SQL from `database/migrations/001_initial_schema.sql`

## Backend (Render)

Alternative to Railway:

1. Go to [Render](https://render.com) and create a new Web Service
2. Connect your GitHub repository
3. Set:
   - Build Command: `cd backend && npm install && npm run build`
   - Start Command: `cd backend && npm run start:prod`
4. Add a PostgreSQL database
5. Add environment variables (same as Railway)
6. Run database migrations

## Google OAuth Setup

1. Go to [Google Cloud Console](https://console.cloud.google.com)
2. Create a new project or select existing
3. Enable Google+ API
4. Create OAuth 2.0 credentials
5. Add authorized redirect URI: `https://your-backend-url/auth/google/callback`
6. Copy Client ID and Client Secret to your backend environment variables

## Database Setup

After deploying, connect to your PostgreSQL database and run:

```bash
psql $DATABASE_URL -f database/migrations/001_initial_schema.sql
```

Or use a database GUI tool to execute the SQL file.

