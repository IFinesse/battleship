# Battleship Game

A minimalistic, elegant Battleship game built with Next.js, NestJS, PostgreSQL, and WebSockets.

## Tech Stack

- **Frontend**: Next.js 14+ (App Router), TypeScript, Tailwind CSS
- **Backend**: NestJS, TypeScript
- **Database**: PostgreSQL
- **Authentication**: Google OAuth
- **Real-time**: WebSockets

## Project Structure

```
.
├── frontend/          # Next.js application
├── backend/           # NestJS application
└── database/          # PostgreSQL migrations and schema
```

## Getting Started

### Prerequisites

- Node.js 18+
- PostgreSQL 14+
- npm or yarn

### Setup

1. Install dependencies:
```bash
cd frontend && npm install
cd ../backend && npm install
```

2. Set up PostgreSQL database and update connection string in backend `.env`

3. Run database migrations:
```bash
cd database && psql -U your_user -d your_database -f migrations/001_initial_schema.sql
```

4. Configure environment variables (see `.env.example` files)

5. Start development servers:
```bash
# Backend (from backend/)
npm run start:dev

# Frontend (from frontend/)
npm run dev
```

## Environment Variables

### Backend (.env)
```
DATABASE_URL=postgresql://user:password@localhost:5432/battleship
JWT_SECRET=your-secret-key
GOOGLE_CLIENT_ID=your-google-client-id
GOOGLE_CLIENT_SECRET=your-google-client-secret
GOOGLE_CALLBACK_URL=http://localhost:3001/auth/google/callback
PORT=3001
```

### Frontend (.env.local)
```
NEXT_PUBLIC_API_URL=http://localhost:3001
```

## Deployment

- Frontend: Deploy to Vercel
- Backend: Deploy to Railway or Render
- Database: Use Railway PostgreSQL or Render PostgreSQL

