"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { DndContext, DragEndEvent, DragMoveEvent, DragOverlay, DragStartEvent } from "@dnd-kit/core";
import { useAuth } from "@/contexts/AuthContext";
import Layout from "@/components/Layout";
import GameBoard, { CellState, cellSizeForBoard } from "@/components/GameBoard";
import DroppableBoard, { BOARD_DROPPABLE_ID } from "@/components/DroppableBoard";
import DraggableItem from "@/components/DraggableItem";
import FigurePreview from "@/components/FigurePreview";
import { api } from "@/lib/api";
import { io, Socket } from "socket.io-client";
import { getAuthToken } from "@/lib/api";
import { getFigureCatalog, FigureDefinition, FleetEntry } from "@/lib/games-api";
import { getOrientations, Position } from "@/lib/shapes";

interface Ship {
  figureId: string;
  positions: Position[];
}

interface Game {
  id: string;
  status: string;
  winnerId?: string | null;
  boardSize: number;
  fleet: FleetEntry[];
  shipPlacements?: (Ship & { playerType: string })[];
  moves?: Array<{
    row: number;
    col: number;
    hit: boolean;
    playerType: string;
  }>;
}

interface RemainingInstance {
  instanceKey: string;
  figureId: string;
}

export default function GamePage() {
  const params = useParams();
  const router = useRouter();
  const { user, loading } = useAuth();
  const gameId = params.id as string;

  const [game, setGame] = useState<Game | null>(null);
  const [loadingGame, setLoadingGame] = useState(true);
  const [placingShips, setPlacingShips] = useState(false);
  const [catalog, setCatalog] = useState<FigureDefinition[]>([]);
  const [userShips, setUserShips] = useState<Ship[]>([]);
  const [rotationByInstance, setRotationByInstance] = useState<Record<string, number>>({});
  const [activeDrag, setActiveDrag] = useState<{ figureId: string; cells: Position[] } | null>(null);
  const [dragPreview, setDragPreview] = useState<{ cells: Position[]; valid: boolean } | null>(null);
  const boardContainerRef = useRef<HTMLDivElement>(null);

  const [socket, setSocket] = useState<Socket | null>(null);
  const socketRef = useRef<Socket | null>(null);
  const seenAiMovesRef = useRef<Set<string>>(new Set());
  const [gameStatus, setGameStatus] = useState<string>("");
  const [isMakingMove, setIsMakingMove] = useState(false);
  const [pendingMove, setPendingMove] = useState<{
    row: number;
    col: number;
  } | null>(null);
  const [resultModal, setResultModal] = useState<{ won: boolean } | null>(
    null
  );
  const [aiThinking, setAiThinking] = useState(false);
  const [lastUserMove, setLastUserMove] = useState<{
    row: number;
    col: number;
  } | null>(null);
  const [lastAiMove, setLastAiMove] = useState<{
    row: number;
    col: number;
  } | null>(null);

  const showGameResult = (won: boolean, delay = 800) => {
    setTimeout(() => setResultModal({ won }), delay);
  };

  useEffect(() => {
    if (!loading && !user) {
      router.push("/auth/login");
      return;
    }

    if (user && gameId) {
      loadGame();
      connectWebSocket();
    }

    return () => {
      socketRef.current?.disconnect();
      socketRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, loading, gameId]);

  useEffect(() => {
    getFigureCatalog()
      .then(setCatalog)
      .catch((error) => console.error("Failed to load figure catalog:", error));
  }, []);

  // Poll while the AI's turn is running, independent of the WebSocket, so
  // the board keeps updating (and eventually unlocks) even if a push update
  // is ever missed. The WebSocket still drives updates when it's working —
  // this is purely a reliability backstop.
  useEffect(() => {
    if (!aiThinking) return;

    let cancelled = false;
    const poll = async () => {
      try {
        const response = await api.get(`/games/${gameId}`);
        if (cancelled) return;
        const data = response.data;

        const newAiMove = (data.moves || [])
          .filter(
            (m: { playerType: string; row: number; col: number }) =>
              m.playerType === "ai" &&
              !seenAiMovesRef.current.has(`${m.row},${m.col}`)
          )
          .pop();
        if (newAiMove) {
          seenAiMovesRef.current.add(`${newAiMove.row},${newAiMove.col}`);
          setLastAiMove({ row: newAiMove.row, col: newAiMove.col });
        }

        setGame(data);
        if (data.status) {
          setGameStatus(data.status);
        }

        if (!data.aiTurnActive) {
          setAiThinking(false);
        }
        if (data.status === "finished") {
          showGameResult(data.winnerId === user?.id, 200);
        }
      } catch (error) {
        console.error("AI turn poll failed:", error);
      }
    };

    const interval = setInterval(poll, 700);
    poll();

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aiThinking, gameId]);

  const loadGame = async () => {
    try {
      const response = await api.get(`/games/${gameId}`);
      const gameData = response.data;
      setGame(gameData);
      setGameStatus(gameData.status);

      if (gameData.shipPlacements) {
        const userShipPlacements = gameData.shipPlacements.filter(
          (sp: Ship & { playerType: string }) => sp.playerType === "user"
        );
        setUserShips(userShipPlacements);
        setPlacingShips(userShipPlacements.length === 0);
      } else {
        setPlacingShips(true);
      }
    } catch (error) {
      console.error("Failed to load game:", error);
      alert("Failed to load game");
      router.push("/");
    } finally {
      setLoadingGame(false);
    }
  };

  const connectWebSocket = () => {
    // Guard against React Strict Mode's dev-only double-invoke of effects,
    // which would otherwise open two sockets for the same game session.
    if (socketRef.current) {
      return;
    }

    const token = getAuthToken();
    const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";
    const newSocket = io(API_URL, {
      auth: { token },
    });
    socketRef.current = newSocket;

    newSocket.emit("join-game", { gameId });
    newSocket.on("connect", () => {
      // Re-join the room after any reconnect so we keep receiving updates.
      newSocket.emit("join-game", { gameId });
    });

    newSocket.on("game-update", (data) => {
      setGame(data);
      if (data.status) {
        setGameStatus(data.status);
      }

      if (data.lastMove && data.lastMove.playerType === "ai") {
        setLastAiMove({ row: data.lastMove.row, col: data.lastMove.col });
      }
      if (data.aiTurnOver) {
        setAiThinking(false);
      }

      if (data.status === "finished") {
        setAiThinking(false);
        showGameResult(data.winnerId === user?.id, 400);
      }
    });

    setSocket(newSocket);
  };

  const boardSize = game?.boardSize ?? 10;

  const createEmptyGrid = (): CellState[][] => {
    return Array.from({ length: boardSize }, () =>
      Array.from({ length: boardSize }, () => "empty" as CellState)
    );
  };

  const buildUserGrid = (): CellState[][] => {
    const grid = createEmptyGrid();

    if (placingShips) {
      userShips.forEach((ship: Ship) => {
        ship.positions.forEach((pos) => {
          grid[pos.row][pos.col] = "ship";
        });
      });
    } else if (game?.shipPlacements) {
      const userShipsFromGame = game.shipPlacements.filter(
        (sp) => (sp as Ship & { playerType?: string }).playerType === "user"
      ) as Ship[];

      userShipsFromGame.forEach((ship: Ship) => {
        ship.positions.forEach((pos) => {
          grid[pos.row][pos.col] = "ship";
        });
      });
    }

    if (game?.moves) {
      const userMoves = game.moves.filter((m) => m.playerType === "ai") || [];

      userMoves.forEach((move) => {
        if (move.hit) {
          grid[move.row][move.col] = "hit";
        } else {
          grid[move.row][move.col] = "miss";
        }
      });
    }

    return grid;
  };

  const buildOpponentGrid = (): CellState[][] => {
    const grid = createEmptyGrid();
    if (!game?.moves) return grid;

    const userMoves = game.moves.filter((m) => m.playerType === "user");

    userMoves.forEach((move) => {
      if (move.hit) {
        grid[move.row][move.col] = "hit";
      } else {
        grid[move.row][move.col] = "miss";
      }
    });

    return grid;
  };

  // Figures still waiting to be placed: the configured fleet minus whatever
  // has already been dropped onto the board, expanded to one tray tile per
  // remaining instance.
  const remainingInstances: RemainingInstance[] = useMemo(() => {
    if (!game) return [];
    const placedCounts: Record<string, number> = {};
    userShips.forEach((s) => {
      placedCounts[s.figureId] = (placedCounts[s.figureId] ?? 0) + 1;
    });

    const instances: RemainingInstance[] = [];
    for (const entry of game.fleet) {
      const remaining = entry.count - (placedCounts[entry.figureId] ?? 0);
      for (let i = 0; i < remaining; i++) {
        instances.push({ instanceKey: `${entry.figureId}-${i}`, figureId: entry.figureId });
      }
    }
    return instances;
  }, [game, userShips]);

  const totalFleetSize = game?.fleet.reduce((sum, e) => sum + e.count, 0) ?? 0;

  const getFigure = (figureId: string): FigureDefinition | undefined =>
    catalog.find((f) => f.id === figureId);

  const getInstanceShape = (figureId: string, instanceKey: string): Position[] | null => {
    const figure = getFigure(figureId);
    if (!figure) return null;
    const orientations = getOrientations(figure);
    const rotation = rotationByInstance[instanceKey] ?? 0;
    return orientations[rotation % orientations.length];
  };

  const handleRotate = (instanceKey: string) => {
    setRotationByInstance((prev) => ({ ...prev, [instanceKey]: (prev[instanceKey] ?? 0) + 1 }));
  };

  const isPlacementValidClientSide = (cells: Position[]): boolean => {
    if (cells.some((c) => c.row < 0 || c.row >= boardSize || c.col < 0 || c.col >= boardSize)) {
      return false;
    }
    const existing = userShips.flatMap((s) => s.positions);
    return !cells.some((c) => existing.some((e) => e.row === c.row && e.col === c.col));
  };

  const computeDragCells = (event: DragMoveEvent | DragEndEvent): Position[] | null => {
    if (event.over?.id !== BOARD_DROPPABLE_ID) return null;
    if (!boardContainerRef.current) return null;

    const data = event.active.data.current as { figureId: string; instanceKey: string } | undefined;
    if (!data) return null;

    const shape = getInstanceShape(data.figureId, data.instanceKey);
    if (!shape) return null;

    const itemRect = event.active.rect.current.translated;
    if (!itemRect) return null;

    const boardRect = boardContainerRef.current.getBoundingClientRect();
    const cellPx = cellSizeForBoard(boardSize);
    const anchorCol = Math.round((itemRect.left - boardRect.left) / cellPx);
    const anchorRow = Math.round((itemRect.top - boardRect.top) / cellPx);

    return shape.map((c) => ({ row: anchorRow + c.row, col: anchorCol + c.col }));
  };

  const handleDragStart = (event: DragStartEvent) => {
    const data = event.active.data.current as { figureId: string; instanceKey: string } | undefined;
    if (!data) return;
    const shape = getInstanceShape(data.figureId, data.instanceKey);
    setActiveDrag(shape ? { figureId: data.figureId, cells: shape } : null);
  };

  const handleDragMove = (event: DragMoveEvent) => {
    const cells = computeDragCells(event);
    if (!cells) {
      setDragPreview(null);
      return;
    }
    setDragPreview({ cells, valid: isPlacementValidClientSide(cells) });
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setDragPreview(null);
    setActiveDrag(null);

    const cells = computeDragCells(event);
    if (!cells || !isPlacementValidClientSide(cells)) return;

    const data = event.active.data.current as { figureId: string; instanceKey: string } | undefined;
    if (!data) return;

    const newShip: Ship = { figureId: data.figureId, positions: cells };
    const updatedShips = [...userShips, newShip];
    setUserShips(updatedShips);

    if (updatedShips.length === totalFleetSize) {
      submitShips(updatedShips);
    }
  };

  const submitShips = async (ships: Ship[]) => {
    try {
      const payload = {
        ships: ships.map((ship) => ({
          figureId: ship.figureId,
          positions: ship.positions.map((pos) => ({
            row: pos.row,
            col: pos.col,
          })),
        })),
      };

      await api.post(`/games/${gameId}/ships`, payload);
      setPlacingShips(false);
      await loadGame();
    } catch (error: unknown) {
      console.error("Failed to place ships:", error);
      const errorMessage =
        (
          error as {
            response?: { data?: { message?: string } };
            message?: string;
          }
        )?.response?.data?.message ||
        (error as { message?: string })?.message ||
        "Failed to place ships";
      console.error(
        "Error details:",
        (error as { response?: { data?: unknown } })?.response?.data
      );
      alert(errorMessage);
      setUserShips([]);
    }
  };

  const handleShoot = async (row: number, col: number) => {
    if (isMakingMove) return;

    if (pendingMove && pendingMove.row === row && pendingMove.col === col) {
      return;
    }

    const rowInt = parseInt(String(row), 10);
    const colInt = parseInt(String(col), 10);

    if (
      isNaN(rowInt) ||
      isNaN(colInt) ||
      rowInt < 0 ||
      rowInt >= boardSize ||
      colInt < 0 ||
      colInt >= boardSize
    ) {
      console.error("Invalid cell coordinates:", { row, col, rowInt, colInt });
      alert("Invalid cell coordinates");
      return;
    }

    setIsMakingMove(true);
    setPendingMove({ row: rowInt, col: colInt });

    try {
      const currentGameResponse = await api.get(`/games/${gameId}`);
      const currentGame = currentGameResponse.data;

      if (currentGame.status !== "in_progress") {
        setGame(currentGame);
        setGameStatus(currentGame.status);
        if (currentGame.status === "finished") {
          showGameResult(currentGame.winnerId === user?.id, 100);
        }
        return;
      }

      const userMoves =
        currentGame.moves?.filter(
          (m: { playerType: string }) => m.playerType === "user"
        ) || [];
      const alreadyShot = userMoves.some(
        (move: { row: number; col: number }) =>
          move.row === rowInt && move.col === colInt
      );

      if (alreadyShot) {
        setGame(currentGame);
        setGameStatus(currentGame.status);
        return;
      }

      const response = await api.post(`/games/${gameId}/move`, {
        row: rowInt,
        col: colInt,
      });
      setLastUserMove({ row: rowInt, col: colInt });
      await loadGame();

      if (response.data.gameFinished) {
        showGameResult(response.data.winner === "user", 500);
      } else if (!response.data.hit) {
        // A miss hands the turn to the AI, which now plays out in the
        // background — keep the board locked until its turn concludes.
        // The effect below polls for that, independent of the WebSocket.
        seenAiMovesRef.current = new Set(
          (game?.moves || [])
            .filter((m) => m.playerType === "ai")
            .map((m) => `${m.row},${m.col}`)
        );
        setAiThinking(true);
      }
    } catch (error: unknown) {
      const errorResponse = error as {
        response?: {
          data?: {
            message?: string | string[];
            error?: string | string[];
          };
          status?: number;
        };
        message?: string;
      };

      const errorData = errorResponse?.response?.data;
      const errorMessage = Array.isArray(errorData?.message)
        ? errorData.message.join(", ")
        : Array.isArray(errorData?.error)
        ? errorData.error.join(", ")
        : errorData?.message ||
          errorData?.error ||
          errorResponse?.message ||
          "Failed to make move";

      console.error("Move error:", {
        error,
        errorMessage,
        status: errorResponse?.response?.status,
        row: rowInt,
        col: colInt,
        errorData,
        fullError: errorResponse,
      });

      const isGameNotInProgress = errorMessage
        .toLowerCase()
        .includes("not in progress");
      const isDuplicateError =
        errorMessage.toLowerCase().includes("duplicate") ||
        errorMessage.toLowerCase().includes("already") ||
        errorMessage.toLowerCase().includes("already been shot");
      const isValidationError =
        errorResponse?.response?.status === 400 &&
        (errorMessage.toLowerCase().includes("must be") ||
          errorMessage.toLowerCase().includes("should be") ||
          errorMessage.toLowerCase().includes("expected") ||
          Array.isArray(errorData?.message) ||
          Array.isArray(errorData?.error));

      await loadGame();

      if (isGameNotInProgress || isDuplicateError) {
        const updatedGameResponse = await api.get(`/games/${gameId}`);
        const updatedGame = updatedGameResponse.data;
        if (updatedGame.status === "finished") {
          showGameResult(updatedGame.winnerId === user?.id, 100);
        }
      } else if (isValidationError) {
        console.error("Validation error - invalid move data:", {
          row: rowInt,
          col: colInt,
        });
        alert(`Invalid move: ${errorMessage}`);
      } else {
        alert(errorMessage);
      }
    } finally {
      setIsMakingMove(false);
      setPendingMove(null);
    }
  };

  if (loading || loadingGame) {
    return (
      <Layout>
        <div className="min-h-screen flex items-center justify-center">
          <div className="text-lg">Loading game...</div>
        </div>
      </Layout>
    );
  }

  if (!game) {
    return (
      <Layout>
        <div className="min-h-screen flex items-center justify-center">
          <div className="text-lg">Game not found</div>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="max-w-6xl mx-auto px-4 py-8">
        <div className="mb-6">
          <button
            onClick={() => router.push("/")}
            className="text-blue-600 hover:text-blue-800 mb-4"
          >
            ← Back to Menu
          </button>
          <h1 className="text-2xl font-bold">Game {gameId.slice(0, 8)}</h1>
          <p className="text-gray-600">
            Status: {gameStatus} · Board: {boardSize}×{boardSize}
          </p>
        </div>

        {placingShips ? (
          <DndContext onDragStart={handleDragStart} onDragMove={handleDragMove} onDragEnd={handleDragEnd}>
            <div className="paper p-6 rounded-lg">
              <h2 className="text-xl font-bold mb-4">Place Your Ships</h2>
              <p className="text-sm text-gray-600 mb-4">
                Drag a figure from your fleet onto the board. Use the rotate button on a
                tile to change its orientation before dragging it.
              </p>

              {remainingInstances.length > 0 && (
                <div className="flex flex-wrap gap-3 mb-6">
                  {remainingInstances.map(({ instanceKey, figureId }) => {
                    const figure = getFigure(figureId);
                    const shape = getInstanceShape(figureId, instanceKey);
                    if (!figure || !shape) return null;
                    return (
                      <div key={instanceKey} className="paper rounded-lg p-3 flex flex-col items-center gap-2">
                        <DraggableItem
                          id={`tray-${instanceKey}`}
                          data={{ figureId, instanceKey }}
                          className="flex flex-col items-center"
                        >
                          <FigurePreview cells={shape} cellPx={12} />
                        </DraggableItem>
                        <div className="text-xs font-medium text-center">{figure.displayName}</div>
                        {figure.rotatable && (
                          <button
                            onClick={() => handleRotate(instanceKey)}
                            className="text-xs px-2 py-1 rounded bg-gray-200 hover:bg-gray-300"
                          >
                            ⟳ Rotate
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {remainingInstances.length > 0 && (
                <p className="text-sm text-gray-600 mb-4">
                  Remaining: {remainingInstances.length} of {totalFleetSize} pieces
                </p>
              )}

              <DroppableBoard
                grid={buildUserGrid()}
                label="Your Board"
                previewCells={dragPreview?.cells}
                previewValid={dragPreview?.valid}
                containerRef={boardContainerRef}
              />
            </div>

            <DragOverlay>
              {activeDrag && <FigurePreview cells={activeDrag.cells} cellPx={cellSizeForBoard(boardSize)} />}
            </DragOverlay>
          </DndContext>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="paper p-6 rounded-lg">
              <GameBoard
                grid={buildUserGrid()}
                showShips={true}
                disabled={true}
                label="Your Board"
                highlightCell={lastAiMove}
              />
            </div>
            <div className="paper p-6 rounded-lg">
              <GameBoard
                grid={buildOpponentGrid()}
                onCellClick={handleShoot}
                disabled={gameStatus !== "in_progress" || isMakingMove || aiThinking}
                label="Opponent Board"
                highlightCell={lastUserMove}
              />
              {(isMakingMove || aiThinking) && (
                <p className="text-sm text-gray-600 mt-2 text-center">
                  {aiThinking ? "AI is taking its shot..." : "Processing move..."}
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {resultModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4">
          <div className="paper rounded-lg p-8 max-w-sm w-full text-center animate-[fadeIn_0.2s_ease-out]">
            <div className="text-5xl mb-4">
              {resultModal.won ? "🎉" : "💥"}
            </div>
            <h2 className="text-2xl font-bold mb-2">
              {resultModal.won ? "Victory!" : "Defeat"}
            </h2>
            <p className="text-gray-600 mb-6">
              {resultModal.won
                ? "You sank the entire enemy fleet."
                : "The AI sank your entire fleet."}
            </p>
            <button
              onClick={() => router.push("/")}
              className="bg-blue-600 text-white px-6 py-3 rounded-lg hover:bg-blue-700 transition-colors w-full"
            >
              Back to Menu
            </button>
          </div>
        </div>
      )}
    </Layout>
  );
}
