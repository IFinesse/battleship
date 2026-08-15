'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import Layout from '@/components/Layout';
import { api } from '@/lib/api';
import { useState } from 'react';

interface Game {
  id: string;
  status: string;
  createdAt: string;
  finishedAt?: string;
  winnerId?: string;
  boardSize?: number;
}

export default function HomePage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const [games, setGames] = useState<Game[]>([]);

  useEffect(() => {
    if (!loading && !user) {
      router.push('/auth/login');
    } else if (user) {
      loadGames();
    }
  }, [user, loading, router]);

  const loadGames = async () => {
    try {
      const response = await api.get('/games');
      setGames(response.data);
    } catch (error) {
      console.error('Failed to load games:', error);
    }
  };

  const handleNewGame = () => {
    router.push('/new-game');
  };

  if (loading) {
    return (
      <Layout>
        <div className="min-h-screen flex items-center justify-center">
          <div className="text-lg">Loading...</div>
        </div>
      </Layout>
    );
  }

  if (!user) {
    return null;
  }

  return (
    <Layout>
      <div className="max-w-4xl mx-auto px-4 py-8">
        <div className="paper p-8 rounded-lg mb-6">
          <h1 className="text-3xl font-bold mb-4">Welcome, {user.name}!</h1>
          <p className="text-gray-600 mb-6">
            Place your ships strategically and sink your opponent's fleet.
          </p>
          <button
            onClick={handleNewGame}
            className="bg-blue-600 text-white px-6 py-3 rounded-lg hover:bg-blue-700 transition-colors"
          >
            New Game
          </button>
        </div>

        {games.length > 0 && (
          <div className="paper p-6 rounded-lg">
            <h2 className="text-xl font-bold mb-4">Recent Games</h2>
            <div className="space-y-2">
              {games.map((game) => (
                <div
                  key={game.id}
                  className="flex justify-between items-center p-3 border rounded-lg hover:bg-gray-50 cursor-pointer"
                  onClick={() => router.push(`/game/${game.id}`)}
                >
                  <div>
                    <span className="font-medium">Game {game.id.slice(0, 8)}</span>
                    <span className="text-sm text-gray-600 ml-2">
                      {game.status}
                    </span>
                    {game.boardSize && (
                      <span className="text-sm text-gray-400 ml-2">
                        {game.boardSize}×{game.boardSize}
                      </span>
                    )}
                  </div>
                  <div className="text-sm text-gray-500">
                    {new Date(game.createdAt).toLocaleDateString()}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </Layout>
  );
}
