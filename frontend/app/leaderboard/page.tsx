'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import Layout from '@/components/Layout';
import { api } from '@/lib/api';

interface LeaderboardEntry {
  userId: string;
  name: string;
  email: string;
  avatarUrl?: string;
  totalGames: number;
  wins: number;
  losses: number;
  winRate: number;
}

export default function LeaderboardPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [myStats, setMyStats] = useState<LeaderboardEntry | null>(null);
  const [loadingData, setLoadingData] = useState(true);

  useEffect(() => {
    if (!loading && !user) {
      router.push('/auth/login');
    } else if (user) {
      loadLeaderboard();
      loadMyStats();
    }
  }, [user, loading, router]);

  const loadLeaderboard = async () => {
    try {
      const response = await api.get('/leaderboard?limit=20');
      setLeaderboard(response.data);
    } catch (error) {
      console.error('Failed to load leaderboard:', error);
    } finally {
      setLoadingData(false);
    }
  };

  const loadMyStats = async () => {
    if (!user) return;
    try {
      const response = await api.get('/leaderboard/my-stats');
      setMyStats(response.data);
    } catch (error) {
      console.error('Failed to load stats:', error);
    }
  };

  if (loading || loadingData) {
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
        <h1 className="text-3xl font-bold mb-8">Leaderboard</h1>

        {myStats && (
          <div className="paper p-6 rounded-lg mb-8 border-2 border-blue-500">
            <h2 className="text-xl font-bold mb-4">Your Statistics</h2>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div>
                <div className="text-sm text-gray-600">Total Games</div>
                <div className="text-2xl font-bold">{myStats.totalGames}</div>
              </div>
              <div>
                <div className="text-sm text-gray-600">Wins</div>
                <div className="text-2xl font-bold text-green-600">
                  {myStats.wins}
                </div>
              </div>
              <div>
                <div className="text-sm text-gray-600">Losses</div>
                <div className="text-2xl font-bold text-red-600">
                  {myStats.losses}
                </div>
              </div>
              <div>
                <div className="text-sm text-gray-600">Win Rate</div>
                <div className="text-2xl font-bold">
                  {myStats.winRate.toFixed(1)}%
                </div>
              </div>
            </div>
          </div>
        )}

        <div className="paper p-6 rounded-lg">
          <h2 className="text-xl font-bold mb-4">Top Players</h2>
          {leaderboard.length === 0 ? (
            <p className="text-gray-600 text-center py-8">
              No games played yet. Be the first!
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b">
                    <th className="text-left py-3 px-4">Rank</th>
                    <th className="text-left py-3 px-4">Player</th>
                    <th className="text-right py-3 px-4">Games</th>
                    <th className="text-right py-3 px-4">Wins</th>
                    <th className="text-right py-3 px-4">Losses</th>
                    <th className="text-right py-3 px-4">Win Rate</th>
                  </tr>
                </thead>
                <tbody>
                  {leaderboard.map((entry, index) => (
                    <tr
                      key={entry.userId}
                      className={`border-b hover:bg-gray-50 ${
                        entry.userId === user?.id ? 'bg-blue-50' : ''
                      }`}
                    >
                      <td className="py-3 px-4 font-medium">
                        {index === 0 && '🥇'}
                        {index === 1 && '🥈'}
                        {index === 2 && '🥉'}
                        {index > 2 && `#${index + 1}`}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          {entry.avatarUrl && (
                            <img
                              src={entry.avatarUrl}
                              alt={entry.name}
                              className="w-8 h-8 rounded-full"
                            />
                          )}
                          <span className="font-medium">{entry.name}</span>
                          {entry.userId === user?.id && (
                            <span className="text-xs text-blue-600">(You)</span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right">
                        {entry.totalGames}
                      </td>
                      <td className="py-3 px-4 text-right text-green-600">
                        {entry.wins}
                      </td>
                      <td className="py-3 px-4 text-right text-red-600">
                        {entry.losses}
                      </td>
                      <td className="py-3 px-4 text-right font-medium">
                        {entry.winRate.toFixed(1)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </Layout>
  );
}

