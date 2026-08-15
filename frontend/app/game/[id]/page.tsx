"use client";

import { useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import Layout from "@/components/Layout";
import GameBoard, { CellState } from "@/components/GameBoard";
import { api } from "@/lib/api";
import { io, Socket } from "socket.io-client";
import { getAuthToken } from "@/lib/api";

interface Ship {
  shipType: string;
  positions: Array<{ row: number; col: number }>;
}

interface Game {
  id: string;
  status: string;
  winnerId?: string | null;
  shipPlacements?: Ship[];
  moves?: Array<{
    row: number;
    col: number;
    hit: boolean;
    playerType: string;
  }>;
}

const SHIP_SIZES: Record<string, number> = {
  carrier: 5,
  battleship: 4,
  cruiser: 3,
  submarine: 3,
  destroyer: 2,
};

const SHIP_NAMES: Record<string, string> = {
  carrier: "Carrier (5)",
  battleship: "Battleship (4)",
  cruiser: "Cruiser (3)",
  submarine: "Submarine (3)",
  destroyer: "Destroyer (2)",
};

export default function GamePage() {
  const params = useParams();
  const router = useRouter();
  const { user, loading } = useAuth();
  const gameId = params.id as string;

  const [game, setGame] = useState<Game | null>(null);
  const [loadingGame, setLoadingGame] = useState(true);
  const [placingShips, setPlacingShips] = useState(false);
  const [selectedShip, setSelectedShip] = useState<string | null>(null);
  const [shipOrientation, setShipOrientation] = useState<
    "horizontal" | "vertical"
  >("horizontal");
  const [userShips, setUserShips] = useState<Ship[]>([]);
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

  const createEmptyGrid = (): CellState[][] => {
    return Array.from({ length: 10 }, () =>
      Array.from({ length: 10 }, () => "empty" as CellState)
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

  const handlePlaceShip = async (row: number, col: number) => {
    if (!selectedShip) return;

    if (userShips.some((s) => s.shipType === selectedShip)) {
      alert("This ship type has already been placed");
      return;
    }

    const size = SHIP_SIZES[selectedShip];
    const positions: Array<{ row: number; col: number }> = [];

    for (let i = 0; i < size; i++) {
      if (shipOrientation === "horizontal") {
        if (col + i >= 10) return;
        positions.push({ row, col: col + i });
      } else {
        if (row + i >= 10) return;
        positions.push({ row: row + i, col });
      }
    }

    const allPositions = userShips.flatMap((s) => s.positions);
    const hasOverlap = positions.some((pos) =>
      allPositions.some(
        (existing) => existing.row === pos.row && existing.col === pos.col
      )
    );

    if (hasOverlap) {
      alert("Ship overlaps with existing ship");
      return;
    }

    const newShip: Ship = {
      shipType: selectedShip,
      positions,
    };

    const updatedShips = [...userShips, newShip];
    setUserShips(updatedShips);
    setSelectedShip(null);

    const requiredShips = Object.keys(SHIP_SIZES);
    if (updatedShips.length === requiredShips.length) {
      await submitShips(updatedShips);
    }
  };

  const submitShips = async (ships: Ship[]) => {
    try {
      const payload = {
        ships: ships.map((ship) => ({
          shipType: ship.shipType,
          positions: ship.positions.map((pos) => ({
            row: pos.row,
            col: pos.col,
          })),
        })),
      };

      console.log("Submitting ships:", payload);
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
      rowInt > 9 ||
      colInt < 0 ||
      colInt > 9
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

  const remainingShips = Object.keys(SHIP_SIZES).filter(
    (shipType) => !userShips.some((s) => s.shipType === shipType)
  );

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
          <p className="text-gray-600">Status: {gameStatus}</p>
        </div>

        {placingShips ? (
          <div className="paper p-6 rounded-lg">
            <h2 className="text-xl font-bold mb-4">Place Your Ships</h2>
            <div className="mb-4">
              <p className="text-sm text-gray-600 mb-2">
                Select a ship and click on the grid to place it
              </p>
              <div className="flex gap-2 mb-4">
                <button
                  onClick={() => setShipOrientation("horizontal")}
                  className={`px-4 py-2 rounded ${
                    shipOrientation === "horizontal"
                      ? "bg-blue-600 text-white"
                      : "bg-gray-200"
                  }`}
                >
                  Horizontal
                </button>
                <button
                  onClick={() => setShipOrientation("vertical")}
                  className={`px-4 py-2 rounded ${
                    shipOrientation === "vertical"
                      ? "bg-blue-600 text-white"
                      : "bg-gray-200"
                  }`}
                >
                  Vertical
                </button>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-5 gap-2 mb-4">
                {Object.entries(SHIP_NAMES).map(([type, name]) => {
                  const isPlaced = userShips.some((s) => s.shipType === type);
                  return (
                    <button
                      key={type}
                      onClick={() => {
                        if (!isPlaced) {
                          setSelectedShip(type);
                        }
                      }}
                      disabled={isPlaced}
                      className={`px-4 py-2 rounded ${
                        selectedShip === type
                          ? "bg-blue-600 text-white"
                          : isPlaced
                          ? "bg-gray-300 text-gray-500 cursor-not-allowed"
                          : "bg-gray-200 hover:bg-gray-300"
                      }`}
                    >
                      {name}
                    </button>
                  );
                })}
              </div>
              {remainingShips.length > 0 && (
                <p className="text-sm text-gray-600">
                  Remaining: {remainingShips.length} ships
                </p>
              )}
            </div>
            <GameBoard
              grid={buildUserGrid()}
              onCellClick={handlePlaceShip}
              showShips={true}
              label="Your Board"
            />
          </div>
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
