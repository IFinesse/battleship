import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken, getDataSourceToken } from '@nestjs/typeorm';
import { BadRequestException } from '@nestjs/common';
import { GamesService } from './games.service';
import { GameLogicService } from './game-logic.service';
import { Game, GameStatus } from './entities/game.entity';
import { ShipPlacement, PlayerType } from './entities/ship-placement.entity';
import { Move } from './entities/move.entity';
import { FleetEntry, Position } from './figures/figure.types';

function createMockRepo() {
  return {
    create: jest.fn((data: any) => data),
    save: jest.fn(async (entity: any) => ({ id: entity.id ?? 'generated-id', ...entity })),
    find: jest.fn(async () => []),
    findOne: jest.fn(async () => null),
    insert: jest.fn(async () => ({})),
    update: jest.fn(async () => ({})),
    delete: jest.fn(async () => ({})),
  };
}

const CLASSIC_FLEET: FleetEntry[] = [
  { figureId: 'carrier', count: 1 },
  { figureId: 'battleship', count: 1 },
  { figureId: 'cruiser', count: 1 },
  { figureId: 'submarine', count: 1 },
  { figureId: 'destroyer', count: 1 },
];

// Valid, mutually non-overlapping, gap-respecting placements for CLASSIC_FLEET
// on a 10x10 board (each ship on its own row, spaced 2 rows apart).
const CLASSIC_PLACEMENTS = [
  { figureId: 'carrier', positions: [0, 1, 2, 3, 4].map((col) => ({ row: 0, col })) },
  { figureId: 'battleship', positions: [0, 1, 2, 3].map((col) => ({ row: 2, col })) },
  { figureId: 'cruiser', positions: [0, 1, 2].map((col) => ({ row: 4, col })) },
  { figureId: 'submarine', positions: [0, 1, 2].map((col) => ({ row: 6, col })) },
  { figureId: 'destroyer', positions: [0, 1].map((col) => ({ row: 8, col })) },
];

function buildGame(overrides: Partial<Game> = {}): Game {
  return {
    id: 'game-1',
    userId: 'user-1',
    aiOpponent: true,
    boardSize: 10,
    fleet: CLASSIC_FLEET,
    status: GameStatus.WAITING,
    winnerId: null,
    userShipsSunk: 0,
    aiShipsSunk: 0,
    createdAt: new Date(),
    finishedAt: null,
    shipPlacements: [],
    moves: [],
    ...overrides,
  } as Game;
}

describe('GamesService', () => {
  let service: GamesService;
  let gameLogicService: GameLogicService;
  let gamesRepo: ReturnType<typeof createMockRepo>;
  let shipPlacementsRepo: ReturnType<typeof createMockRepo>;
  let movesRepo: ReturnType<typeof createMockRepo>;
  let statsRepo: ReturnType<typeof createMockRepo>;

  beforeEach(async () => {
    gamesRepo = createMockRepo();
    shipPlacementsRepo = createMockRepo();
    movesRepo = createMockRepo();
    statsRepo = createMockRepo();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GamesService,
        GameLogicService,
        { provide: getRepositoryToken(Game), useValue: gamesRepo },
        { provide: getRepositoryToken(ShipPlacement), useValue: shipPlacementsRepo },
        { provide: getRepositoryToken(Move), useValue: movesRepo },
        { provide: getDataSourceToken(), useValue: { getRepository: jest.fn(() => statsRepo) } },
      ],
    }).compile();

    service = module.get<GamesService>(GamesService);
    gameLogicService = module.get<GameLogicService>(GameLogicService);
  });

  describe('placeShips', () => {
    it('rejects a submission with an extra ship not in the fleet', async () => {
      const game = buildGame();
      gamesRepo.findOne.mockResolvedValue(game);
      shipPlacementsRepo.find.mockResolvedValue([]);

      await expect(
        service.placeShips('game-1', 'user-1', {
          ships: [...CLASSIC_PLACEMENTS, { figureId: 'tetromino-o', positions: [{ row: 9, col: 9 }] }] as any,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects a submission missing a required ship', async () => {
      const game = buildGame();
      gamesRepo.findOne.mockResolvedValue(game);
      shipPlacementsRepo.find.mockResolvedValue([]);

      await expect(
        service.placeShips('game-1', 'user-1', { ships: CLASSIC_PLACEMENTS.slice(0, 4) as any }),
      ).rejects.toThrow(BadRequestException);
    });

    it('accepts an exact match and mirrors the fleet exactly for the AI', async () => {
      const game = buildGame();
      gamesRepo.findOne.mockResolvedValue(game);
      shipPlacementsRepo.find.mockResolvedValue([]);

      await service.placeShips('game-1', 'user-1', { ships: CLASSIC_PLACEMENTS as any });

      // Two inserts: the user's ships, then the AI's mirrored ships.
      expect(shipPlacementsRepo.insert).toHaveBeenCalledTimes(2);

      const [userInsertArg] = shipPlacementsRepo.insert.mock.calls[0];
      expect(userInsertArg.map((s: any) => s.figureId).sort()).toEqual(
        CLASSIC_PLACEMENTS.map((s) => s.figureId).sort(),
      );

      const [aiInsertArg] = shipPlacementsRepo.insert.mock.calls[1];
      const aiFigureIds = aiInsertArg.map((s: any) => s.figureId).sort();
      const expectedFigureIds = CLASSIC_FLEET.flatMap((e) => Array(e.count).fill(e.figureId)).sort();
      expect(aiFigureIds).toEqual(expectedFigureIds);

      // Every AI placement independently re-validates and none overlap each other.
      const allAiPositions: Position[] = [];
      for (const ship of aiInsertArg) {
        const result = gameLogicService.validateFigurePlacement(
          ship.figureId,
          ship.positions,
          allAiPositions,
          game.boardSize,
        );
        expect(result.valid).toBe(true);
        allAiPositions.push(...ship.positions);
      }

      expect(gamesRepo.update).toHaveBeenCalledWith('game-1', { status: GameStatus.IN_PROGRESS });
    });

    it('rolls back the user ships and resets status when AI placement fails', async () => {
      const game = buildGame();
      gamesRepo.findOne.mockResolvedValue(game);
      shipPlacementsRepo.find.mockResolvedValue([]);
      jest.spyOn(gameLogicService, 'attemptFleetPlacement').mockReturnValueOnce(null);

      await expect(
        service.placeShips('game-1', 'user-1', { ships: CLASSIC_PLACEMENTS as any }),
      ).rejects.toThrow(BadRequestException);

      expect(shipPlacementsRepo.delete).toHaveBeenCalledWith({ gameId: 'game-1', playerType: PlayerType.USER });
      expect(gamesRepo.update).toHaveBeenCalledWith('game-1', { status: GameStatus.WAITING });
    });
  });

  describe('makeMove', () => {
    it('rejects a move outside the board bounds', async () => {
      const game = buildGame({ status: GameStatus.IN_PROGRESS });
      gamesRepo.findOne.mockResolvedValue(game);

      await expect(
        service.makeMove('game-1', 'user-1', { row: 15, col: 0 }),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects shooting an already-shot cell', async () => {
      const game = buildGame({ status: GameStatus.IN_PROGRESS });
      gamesRepo.findOne.mockResolvedValue(game);
      movesRepo.findOne.mockResolvedValue({ id: 'existing-move' });

      await expect(
        service.makeMove('game-1', 'user-1', { row: 0, col: 0 }),
      ).rejects.toThrow(BadRequestException);
    });

    it('sinking the final cell of a ship sets figureSunk and marks its ring as misses', async () => {
      const game = buildGame({ status: GameStatus.IN_PROGRESS, aiShipsSunk: 0 });
      const aiDestroyer = {
        gameId: 'game-1',
        playerType: PlayerType.AI,
        figureId: 'destroyer',
        positions: [{ row: 0, col: 0 }, { row: 0, col: 1 }],
      };

      gamesRepo.findOne.mockResolvedValue(game);
      movesRepo.findOne.mockResolvedValue(null); // this cell hasn't been shot yet
      shipPlacementsRepo.find.mockResolvedValue([aiDestroyer]);
      // Prior user move: already hit (0,0). Shooting (0,1) now completes the sink.
      movesRepo.find.mockResolvedValue([{ row: 0, col: 0, hit: true }]);

      const result = await service.makeMove('game-1', 'user-1', { row: 0, col: 1 });

      expect(result.hit).toBe(true);
      expect(result.figureSunk).toBe('destroyer');

      // One save for the shot itself, plus one per adjacent ring cell that
      // hasn't been shot yet (destroyer at (0,0)-(0,1) rings to (0,2),(1,0),(1,1),(1,2)).
      expect(movesRepo.save).toHaveBeenCalledTimes(1 + 4);
      const savedFigureSunkValues = movesRepo.save.mock.calls.map(([m]: any[]) => m.figureSunk);
      expect(savedFigureSunkValues.filter((v: any) => v === 'destroyer')).toHaveLength(1);
    });

    it('sinking the last AI ship finishes the game with the user as winner', async () => {
      const game = buildGame({ status: GameStatus.IN_PROGRESS, aiShipsSunk: 0 });
      const aiDestroyer = {
        gameId: 'game-1',
        playerType: PlayerType.AI,
        figureId: 'destroyer',
        positions: [{ row: 0, col: 0 }, { row: 0, col: 1 }],
      };

      gamesRepo.findOne.mockResolvedValue(game);
      movesRepo.findOne.mockResolvedValue(null);
      shipPlacementsRepo.find.mockResolvedValue([aiDestroyer]);
      movesRepo.find.mockResolvedValue([{ row: 0, col: 0, hit: true }]);

      const result = await service.makeMove('game-1', 'user-1', { row: 0, col: 1 });

      expect(result.gameFinished).toBe(true);
      expect(result.winner).toBe('user');
      expect(gamesRepo.update).toHaveBeenCalledWith(
        'game-1',
        expect.objectContaining({ status: GameStatus.FINISHED, winnerId: 'user-1' }),
      );
      expect(statsRepo.save).toHaveBeenCalled();
    });

    it('a hit that does not sink anything does not lock in the AI turn', async () => {
      const game = buildGame({ status: GameStatus.IN_PROGRESS, aiShipsSunk: 0 });
      const aiCarrier = {
        gameId: 'game-1',
        playerType: PlayerType.AI,
        figureId: 'carrier',
        positions: [0, 1, 2, 3, 4].map((col) => ({ row: 0, col })),
      };

      gamesRepo.findOne.mockResolvedValue(game);
      movesRepo.findOne.mockResolvedValue(null);
      shipPlacementsRepo.find.mockResolvedValue([aiCarrier]);
      movesRepo.find.mockResolvedValue([]); // no prior hits

      const result = await service.makeMove('game-1', 'user-1', { row: 0, col: 0 });

      expect(result.hit).toBe(true);
      expect(result.figureSunk).toBeUndefined();
      expect(service.isAiTurnActive('game-1')).toBe(false);
    });

    it('a miss immediately locks in the AI turn', async () => {
      jest.useFakeTimers();
      try {
        const game = buildGame({ status: GameStatus.IN_PROGRESS });
        const aiCarrier = {
          gameId: 'game-1',
          playerType: PlayerType.AI,
          figureId: 'carrier',
          positions: [0, 1, 2, 3, 4].map((col) => ({ row: 0, col })),
        };
        gamesRepo.findOne.mockResolvedValue(game);
        movesRepo.findOne.mockResolvedValue(null);
        // An unsunk AI ship exists elsewhere on the board, so "all AI ships
        // sunk" is false (not vacuously true from an empty fleet).
        shipPlacementsRepo.find.mockResolvedValue([aiCarrier]);
        movesRepo.find.mockResolvedValue([]);

        const result = await service.makeMove('game-1', 'user-1', { row: 5, col: 5 });

        expect(result.hit).toBe(false);
        expect(service.isAiTurnActive('game-1')).toBe(true);
      } finally {
        jest.useRealTimers();
      }
    });
  });
});
