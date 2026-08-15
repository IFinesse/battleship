'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { DndContext, DragEndEvent, useDroppable } from '@dnd-kit/core';
import { useAuth } from '@/contexts/AuthContext';
import Layout from '@/components/Layout';
import FigurePreview from '@/components/FigurePreview';
import DraggableItem from '@/components/DraggableItem';
import { getFigureCatalog, validateFleet, createGame, FigureDefinition } from '@/lib/games-api';

const BOARD_SIZES = [10, 20, 30, 40];
const CATEGORY_LABELS: Record<string, string> = {
  line: 'Lines',
  tetromino: 'Tetrominoes',
  digit: 'Digits',
};
const MIN_FLEET_SIZE = 5;

function FleetTray({
  fleet,
  catalog,
  onDecrement,
}: {
  fleet: Record<string, number>;
  catalog: FigureDefinition[];
  onDecrement: (figureId: string) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: 'fleet-tray' });
  const entries = Object.entries(fleet).filter(([, count]) => count > 0);

  return (
    <div
      ref={setNodeRef}
      className={`min-h-[140px] rounded-lg border-2 border-dashed p-4 flex flex-wrap gap-3 transition-colors ${
        isOver ? 'border-blue-500 bg-blue-50' : 'border-gray-300'
      }`}
    >
      {entries.length === 0 && (
        <p className="text-gray-400 text-sm self-center mx-auto">
          Drag figures here to build your fleet (at least {MIN_FLEET_SIZE} pieces)
        </p>
      )}
      {entries.map(([figureId, count]) => {
        const figure = catalog.find((f) => f.id === figureId);
        if (!figure) return null;
        return (
          <div key={figureId} className="paper rounded-lg p-3 flex flex-col items-center gap-2">
            <FigurePreview cells={figure.cells} cellPx={10} />
            <div className="text-xs font-medium text-center">{figure.displayName}</div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => onDecrement(figureId)}
                className="w-6 h-6 rounded bg-gray-200 hover:bg-gray-300 text-sm leading-none"
              >
                −
              </button>
              <span className="text-sm font-semibold">×{count}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default function NewGamePage() {
  const { user, loading } = useAuth();
  const router = useRouter();

  const [step, setStep] = useState<'board-size' | 'fleet'>('board-size');
  const [boardSize, setBoardSize] = useState<number | null>(null);
  const [catalog, setCatalog] = useState<FigureDefinition[]>([]);
  const [fleet, setFleet] = useState<Record<string, number>>({});
  const [fitCheck, setFitCheck] = useState<{ fits: boolean } | null>(null);
  const [checkingFit, setCheckingFit] = useState(false);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (!loading && !user) {
      router.push('/auth/login');
    }
  }, [user, loading, router]);

  useEffect(() => {
    getFigureCatalog()
      .then(setCatalog)
      .catch((error) => console.error('Failed to load figure catalog:', error));
  }, []);

  const totalPieces = Object.values(fleet).reduce((sum, c) => sum + c, 0);

  useEffect(() => {
    if (!boardSize || totalPieces === 0) {
      setFitCheck(null);
      return;
    }
    setCheckingFit(true);
    const handle = setTimeout(async () => {
      try {
        const fleetArray = Object.entries(fleet)
          .filter(([, count]) => count > 0)
          .map(([figureId, count]) => ({ figureId, count }));
        const result = await validateFleet(boardSize, fleetArray);
        setFitCheck(result);
      } catch (error) {
        console.error('Fleet capacity check failed:', error);
      } finally {
        setCheckingFit(false);
      }
    }, 400);
    return () => clearTimeout(handle);
  }, [boardSize, fleet, totalPieces]);

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (over?.id !== 'fleet-tray') return;
    const figureId = active.data.current?.figureId as string | undefined;
    if (!figureId) return;
    setFleet((prev) => ({ ...prev, [figureId]: (prev[figureId] ?? 0) + 1 }));
  };

  const handleDecrement = (figureId: string) => {
    setFleet((prev) => {
      const next = { ...prev };
      if (next[figureId] > 1) {
        next[figureId] -= 1;
      } else {
        delete next[figureId];
      }
      return next;
    });
  };

  const handleStartGame = async () => {
    if (!boardSize) return;
    setCreating(true);
    try {
      const fleetArray = Object.entries(fleet)
        .filter(([, count]) => count > 0)
        .map(([figureId, count]) => ({ figureId, count }));
      const game = await createGame({ aiOpponent: true, boardSize, fleet: fleetArray });
      router.push(`/game/${game.id}`);
    } catch (error) {
      console.error('Failed to create game:', error);
      alert('Failed to create game. Please try again.');
    } finally {
      setCreating(false);
    }
  };

  if (loading || !user) {
    return (
      <Layout>
        <div className="min-h-screen flex items-center justify-center">
          <div className="text-lg">Loading...</div>
        </div>
      </Layout>
    );
  }

  const categories: FigureDefinition['category'][] = ['line', 'tetromino', 'digit'];
  const canStart = !creating && !checkingFit && totalPieces >= MIN_FLEET_SIZE && !!fitCheck?.fits;

  return (
    <Layout>
      <div className="max-w-5xl mx-auto px-4 py-8">
        <h1 className="text-2xl font-bold mb-6">New Game</h1>

        {step === 'board-size' && (
          <div className="paper p-8 rounded-lg">
            <h2 className="text-xl font-bold mb-4">Choose a board size</h2>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
              {BOARD_SIZES.map((size) => (
                <button
                  key={size}
                  onClick={() => setBoardSize(size)}
                  className={`p-6 rounded-lg border-2 text-center font-semibold transition-colors ${
                    boardSize === size
                      ? 'border-blue-600 bg-blue-50 text-blue-700'
                      : 'border-gray-200 hover:border-gray-300'
                  }`}
                >
                  {size} × {size}
                </button>
              ))}
            </div>
            <button
              onClick={() => setStep('fleet')}
              disabled={!boardSize}
              className="bg-blue-600 text-white px-6 py-3 rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              Next: Build Your Fleet
            </button>
          </div>
        )}

        {step === 'fleet' && boardSize && (
          <DndContext onDragEnd={handleDragEnd}>
            <div className="paper p-8 rounded-lg">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-xl font-bold">
                  Build your fleet — {boardSize} × {boardSize} board
                </h2>
                <button
                  onClick={() => setStep('board-size')}
                  className="text-sm text-blue-600 hover:text-blue-800"
                >
                  Change board size
                </button>
              </div>
              <p className="text-sm text-gray-600 mb-4">
                Drag any figure into your fleet below. Pick at least {MIN_FLEET_SIZE} pieces
                total — any mix, any quantity. The AI will place the exact same fleet.
              </p>

              {categories.map((category) => {
                const figures = catalog.filter((f) => f.category === category);
                if (figures.length === 0) return null;
                return (
                  <div key={category} className="mb-4">
                    <h3 className="text-sm font-semibold text-gray-500 mb-2">
                      {CATEGORY_LABELS[category]}
                    </h3>
                    <div className="flex gap-3 overflow-x-auto pb-2">
                      {figures.map((figure) => (
                        <DraggableItem
                          key={figure.id}
                          id={`catalog-${figure.id}`}
                          data={{ figureId: figure.id }}
                          className="paper rounded-lg p-3 flex flex-col items-center gap-1 flex-shrink-0"
                        >
                          <FigurePreview cells={figure.cells} cellPx={10} />
                          <div className="text-xs font-medium whitespace-nowrap">
                            {figure.displayName}
                          </div>
                        </DraggableItem>
                      ))}
                    </div>
                  </div>
                );
              })}

              <h3 className="text-sm font-semibold text-gray-500 mt-6 mb-2">
                Your Fleet ({totalPieces} piece{totalPieces === 1 ? '' : 's'})
              </h3>
              <FleetTray fleet={fleet} catalog={catalog} onDecrement={handleDecrement} />

              <div className="mt-4 min-h-[20px]">
                {totalPieces > 0 && totalPieces < MIN_FLEET_SIZE && (
                  <p className="text-sm text-amber-600">
                    Need at least {MIN_FLEET_SIZE - totalPieces} more piece(s).
                  </p>
                )}
                {checkingFit && <p className="text-sm text-gray-500">Checking fit…</p>}
                {!checkingFit && fitCheck && !fitCheck.fits && (
                  <p className="text-sm text-red-600">
                    This fleet doesn&apos;t fit on a {boardSize} × {boardSize} board — remove
                    some pieces or pick a bigger board.
                  </p>
                )}
                {!checkingFit && fitCheck?.fits && totalPieces >= MIN_FLEET_SIZE && (
                  <p className="text-sm text-green-600">Fits the board ✓</p>
                )}
              </div>

              <button
                onClick={handleStartGame}
                disabled={!canStart}
                className="mt-4 bg-blue-600 text-white px-6 py-3 rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                {creating ? 'Creating...' : 'Start Game'}
              </button>
            </div>
          </DndContext>
        )}
      </div>
    </Layout>
  );
}
