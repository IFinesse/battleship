import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, QueryFailedError } from 'typeorm';
import { Game, GameStatus } from './entities/game.entity';
import { ShipPlacement, PlayerType } from './entities/ship-placement.entity';
import { Move } from './entities/move.entity';
import { CreateGameDto } from './dto/create-game.dto';
import { PlaceShipsDto } from './dto/place-ships.dto';
import { MakeMoveDto } from './dto/make-move.dto';
import { GameLogicService } from './game-logic.service';
import { FleetEntry, Position } from './figures/figure.types';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { UserStats } from '../users/entities/user-stats.entity';

@Injectable()
export class GamesService {
  constructor(
    @InjectRepository(Game)
    private gamesRepository: Repository<Game>,
    @InjectRepository(ShipPlacement)
    private shipPlacementsRepository: Repository<ShipPlacement>,
    @InjectRepository(Move)
    private movesRepository: Repository<Move>,
    @InjectDataSource()
    private dataSource: DataSource,
    private gameLogicService: GameLogicService,
  ) {}

  private gameGateway: any;

  // Games currently running an AI turn in the background; new moves are
  // rejected while a game's turn is locked so the user can't fire again
  // before the AI has finished responding.
  private aiTurnLocks = new Set<string>();

  isAiTurnActive(gameId: string): boolean {
    return this.aiTurnLocks.has(gameId);
  }

  setGateway(gateway: any) {
    this.gameGateway = gateway;
  }

  async create(userId: string, createGameDto: CreateGameDto): Promise<Game> {
    const game = this.gamesRepository.create({
      userId,
      aiOpponent: createGameDto.aiOpponent ?? true,
      boardSize: createGameDto.boardSize,
      fleet: createGameDto.fleet,
      status: GameStatus.WAITING,
    });
    return this.gamesRepository.save(game);
  }

  async findOne(id: string, userId: string): Promise<Game> {
    const game = await this.gamesRepository.findOne({
      where: { id },
      relations: ['shipPlacements', 'moves'],
    });

    if (!game) {
      throw new NotFoundException('Game not found');
    }

    if (game.userId !== userId) {
      throw new ForbiddenException('You do not have access to this game');
    }

    return game;
  }

  async findAll(userId: string): Promise<Game[]> {
    return this.gamesRepository.find({
      where: { userId },
      order: { createdAt: 'DESC' },
      take: 20,
    });
  }

  async placeShips(
    gameId: string,
    userId: string,
    placeShipsDto: PlaceShipsDto,
  ): Promise<Game> {
    const game = await this.findOne(gameId, userId);

    if (game.status !== GameStatus.WAITING && game.status !== GameStatus.PLACING_SHIPS) {
      throw new BadRequestException('Cannot place ships at this game stage');
    }

    // Check if user already placed ships
    const existingUserShips = await this.shipPlacementsRepository.find({
      where: { gameId, playerType: PlayerType.USER },
    });

    if (existingUserShips.length > 0) {
      throw new BadRequestException('Ships already placed');
    }

    // The submitted ships must match this game's configured fleet exactly
    // (same figures, same counts) — no more, no less.
    const requiredFigureIds = this.expandFleet(game.fleet);
    const submittedFigureIds = placeShipsDto.ships.map((s) => s.figureId);
    if (!this.multisetsEqual(requiredFigureIds, submittedFigureIds)) {
      throw new BadRequestException(
        "Submitted ships must match this game's configured fleet exactly",
      );
    }

    // Validate all ship placements
    const allPositions: Position[] = [];
    for (const ship of placeShipsDto.ships) {
      const validation = this.gameLogicService.validateFigurePlacement(
        ship.figureId,
        ship.positions,
        allPositions,
        game.boardSize,
      );

      if (!validation.valid) {
        throw new BadRequestException(
          `Invalid placement for ${ship.figureId}: ${validation.error}`,
        );
      }

      allPositions.push(...ship.positions);
    }

    try {
      // Save ship placements using insert to avoid relation issues
      const shipPlacementsData = placeShipsDto.ships.map((ship) => ({
        gameId: gameId,
        playerType: PlayerType.USER,
        figureId: ship.figureId,
        positions: ship.positions,
      }));

      await this.shipPlacementsRepository.insert(shipPlacementsData);

      // Update game status
      await this.gamesRepository.update(gameId, {
        status: GameStatus.PLACING_SHIPS,
      });

      // If AI opponent, place AI ships automatically (mirroring the exact
      // same fleet the player just placed)
      if (game.aiOpponent) {
        try {
          await this.placeAIShips(game);
          await this.gamesRepository.update(gameId, {
            status: GameStatus.IN_PROGRESS,
          });
        } catch (aiError) {
          console.error('Error placing AI ships:', aiError);
          console.error('AI Error stack:', aiError instanceof Error ? aiError.stack : 'No stack trace');
          // Rollback user ships if AI placement fails
          await this.shipPlacementsRepository.delete({
            gameId,
            playerType: PlayerType.USER,
          });
          await this.gamesRepository.update(gameId, {
            status: GameStatus.WAITING,
          });
          throw new BadRequestException(
            `Failed to place AI ships: ${aiError instanceof Error ? aiError.message : 'Unknown error'}`,
          );
        }
      }

      return this.findOne(gameId, userId);
    } catch (error) {
      console.error('Error placing ships:', error);
      console.error('Error stack:', error instanceof Error ? error.stack : 'No stack trace');
      if (error instanceof NotFoundException || error instanceof BadRequestException) {
        throw error;
      }
      throw new BadRequestException(
        `Failed to place ships: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
    }
  }

  private async placeAIShips(game: Game): Promise<void> {
    const requiredCount = this.expandFleet(game.fleet).length;
    const placed = this.gameLogicService.attemptFleetPlacement(game.fleet, game.boardSize, 2000);

    if (!placed || placed.length !== requiredCount) {
      throw new Error(`Failed to place all AI ships (expected ${requiredCount})`);
    }

    const shipPlacementsData = placed.map((ship) => ({
      gameId: game.id,
      playerType: PlayerType.AI,
      figureId: ship.figureId,
      positions: ship.positions,
    }));

    await this.shipPlacementsRepository.insert(shipPlacementsData);
  }

  /** Expands a fleet ({figureId, count}[]) into one entry per individual piece. */
  private expandFleet(fleet: FleetEntry[]): string[] {
    const ids: string[] = [];
    for (const entry of fleet ?? []) {
      for (let i = 0; i < entry.count; i++) {
        ids.push(entry.figureId);
      }
    }
    return ids;
  }

  private multisetsEqual(a: string[], b: string[]): boolean {
    if (a.length !== b.length) return false;
    const sortedA = [...a].sort();
    const sortedB = [...b].sort();
    return sortedA.every((v, i) => v === sortedB[i]);
  }

  async makeMove(
    gameId: string,
    userId: string,
    makeMoveDto: MakeMoveDto,
  ): Promise<{ hit: boolean; figureSunk?: string; gameFinished?: boolean; winner?: string }> {
    if (this.aiTurnLocks.has(gameId)) {
      throw new BadRequestException("Please wait for the AI's turn to finish");
    }

    const game = await this.findOne(gameId, userId);

    if (game.status !== GameStatus.IN_PROGRESS) {
      throw new BadRequestException('Game is not in progress');
    }

    if (
      makeMoveDto.row < 0 ||
      makeMoveDto.row >= game.boardSize ||
      makeMoveDto.col < 0 ||
      makeMoveDto.col >= game.boardSize
    ) {
      throw new BadRequestException('Move is outside the board');
    }

    // Check if this position was already shot
    const existingMove = await this.movesRepository.findOne({
      where: {
        gameId,
        row: makeMoveDto.row,
        col: makeMoveDto.col,
        playerType: PlayerType.USER,
      },
    });

    if (existingMove) {
      throw new BadRequestException('This position has already been shot');
    }

    // Get AI ship placements
    const aiShips = await this.shipPlacementsRepository.find({
      where: { gameId, playerType: PlayerType.AI },
    });

    // Check for hit
    const hitResult = this.gameLogicService.checkHit(
      makeMoveDto.row,
      makeMoveDto.col,
      aiShips.map((s) => ({ positions: s.positions as Position[] })),
    );

    // Get all user moves to check if ship is sunk
    const userMoves = await this.movesRepository.find({
      where: { gameId, playerType: PlayerType.USER },
    });

    const allUserMoves = [
      ...userMoves,
      { row: makeMoveDto.row, col: makeMoveDto.col, hit: hitResult.hit },
    ];

    let figureSunk: string | undefined;
    let sunkShipPositions: Position[] | undefined;
    if (hitResult.hit) {
      // Check if this hit sunk a ship (must not have already been sunk by a previous move)
      for (const ship of aiShips) {
        const positions = ship.positions as Position[];
        const wasAlreadySunk = positions.every((pos) =>
          userMoves.some(
            (m) => m.row === pos.row && m.col === pos.col && m.hit,
          ),
        );
        if (wasAlreadySunk) {
          continue;
        }
        const allHit = positions.every((pos) =>
          allUserMoves.some(
            (m) => m.row === pos.row && m.col === pos.col && m.hit,
          ),
        );
        if (allHit) {
          figureSunk = ship.figureId;
          sunkShipPositions = positions;
          game.aiShipsSunk += 1;
          break;
        }
      }
    }

    // Save move - handle race condition where duplicate request tries to insert same move
    let move: Move;
    try {
      move = this.movesRepository.create({
        gameId,
        playerType: PlayerType.USER,
        row: makeMoveDto.row,
        col: makeMoveDto.col,
        hit: hitResult.hit,
        figureSunk: figureSunk || null,
      });
      await this.movesRepository.save(move);

      // If a ship was sunk, mark all adjacent cells as misses
      if (figureSunk && sunkShipPositions) {
        const allMovesIncludingCurrent = [...userMoves, move];
        await this.markAdjacentCellsAsMisses(
          gameId,
          PlayerType.USER,
          sunkShipPositions,
          allMovesIncludingCurrent,
          game.boardSize,
        );
      }
    } catch (error) {
      // Handle unique constraint violation (race condition)
      const pgError = error as any;
      if (
        error instanceof QueryFailedError &&
        (pgError.code === '23505' ||
          pgError.driverError?.code === '23505' ||
          (pgError.message && pgError.message.includes('duplicate key')))
      ) {
        // Move was already created by another request, try to find it with retry
        let existingMove: Move | null = null;
        const maxRetries = 3;
        for (let i = 0; i < maxRetries; i++) {
          existingMove = await this.movesRepository.findOne({
            where: {
              gameId,
              row: makeMoveDto.row,
              col: makeMoveDto.col,
              playerType: PlayerType.USER,
            },
          });

          if (existingMove) {
            break;
          }

          // Wait a bit before retrying (exponential backoff)
          if (i < maxRetries - 1) {
            await new Promise(resolve => setTimeout(resolve, 50 * (i + 1)));
          }
        }

        if (!existingMove) {
          // Move exists (constraint violation proves it) but we can't retrieve it yet
          // This can happen due to transaction isolation - reload game state and return success
          const currentGame = await this.findOne(gameId, userId);

          // Re-check if move exists now
          existingMove = await this.movesRepository.findOne({
            where: {
              gameId,
              row: makeMoveDto.row,
              col: makeMoveDto.col,
              playerType: PlayerType.USER,
            },
          });

          if (!existingMove) {
            // Still can't find it - this is unusual but treat as duplicate success
            // The constraint violation means the move exists, so return success
            return {
              hit: hitResult.hit,
              figureSunk: figureSunk || undefined,
              gameFinished: currentGame.status === GameStatus.FINISHED,
              winner: currentGame.status === GameStatus.FINISHED
                ? (currentGame.winnerId === userId ? 'user' : 'ai')
                : undefined,
            };
          }
        }

        move = existingMove;
        hitResult.hit = existingMove.hit;
        figureSunk = existingMove.figureSunk || undefined;

        // Wait a bit for the other request to finish processing
        await new Promise(resolve => setTimeout(resolve, 100));

        // Reload game to get current state (other request should have updated it)
        let currentGame = await this.findOne(gameId, userId);
        if (currentGame.status === GameStatus.FINISHED) {
          return {
            hit: existingMove.hit,
            figureSunk: existingMove.figureSunk || undefined,
            gameFinished: true,
            winner: currentGame.winnerId === userId ? 'user' : 'ai',
          };
        }

        // Verify game state is consistent - check if game should be finished
        const allUserMovesFresh = await this.movesRepository.find({
          where: { gameId, playerType: PlayerType.USER },
        });
        const aiShipsFresh = await this.shipPlacementsRepository.find({
          where: { gameId, playerType: PlayerType.AI },
        });

        const allAIShipsSunk = this.gameLogicService.areAllShipsSunk(
          aiShipsFresh.map((s) => ({ positions: s.positions as Position[] })),
          allUserMovesFresh,
        );

        // Reload game again to get latest status before checking
        currentGame = await this.findOne(gameId, userId);
        if (allAIShipsSunk && currentGame.status !== GameStatus.FINISHED) {
          // Game should be finished but isn't - finish it
          await this.gamesRepository.update(gameId, {
            status: GameStatus.FINISHED,
            winnerId: userId,
            finishedAt: new Date(),
            aiShipsSunk: currentGame.aiShipsSunk,
          });
          await this.updateUserStats(userId, true);
          currentGame = await this.findOne(gameId, userId);
          return {
            hit: existingMove.hit,
            figureSunk: existingMove.figureSunk || undefined,
            gameFinished: true,
            winner: 'user',
          };
        }

        // Reload one more time to get latest state after potential AI move
        currentGame = await this.findOne(gameId, userId);
        return {
          hit: existingMove.hit,
          figureSunk: existingMove.figureSunk || undefined,
          gameFinished: currentGame.status === GameStatus.FINISHED,
          winner: currentGame.status === GameStatus.FINISHED
            ? (currentGame.winnerId === userId ? 'user' : 'ai')
            : undefined,
        };
      } else {
        throw error;
      }
    }

    // Check if all AI ships are sunk
    const allAIShipsSunk = this.gameLogicService.areAllShipsSunk(
      aiShips.map((s) => ({ positions: s.positions as Position[] })),
      allUserMoves,
    );

    if (allAIShipsSunk) {
      await this.gamesRepository.update(gameId, {
        status: GameStatus.FINISHED,
        winnerId: userId,
        finishedAt: new Date(),
        aiShipsSunk: game.aiShipsSunk,
      });
      await this.updateUserStats(userId, true);

      await this.broadcastGameUpdate(gameId, userId, {
        row: makeMoveDto.row,
        col: makeMoveDto.col,
        playerType: 'user',
        hit: hitResult.hit,
      });

      return { hit: hitResult.hit, figureSunk, gameFinished: true, winner: 'user' };
    }

    // Persist aiShipsSunk (unchanged unless this move sank a ship above).
    await this.gamesRepository.update(gameId, {
      aiShipsSunk: game.aiShipsSunk,
    });

    await this.broadcastGameUpdate(gameId, userId, {
      row: makeMoveDto.row,
      col: makeMoveDto.col,
      playerType: 'user',
      hit: hitResult.hit,
    });

    if (!hitResult.hit) {
      // Turn passes to the AI only on a miss; respond immediately and let the
      // AI's turn play out in the background so the user's own shot shows up
      // right away instead of waiting for the AI to finish responding.
      this.aiTurnLocks.add(gameId);
      this.runAITurn(gameId, userId, game.boardSize, game.fleet).finally(() => {
        this.aiTurnLocks.delete(gameId);
      });
    }
    // else: user hit but didn't sink the fleet — they shoot again, AI doesn't move.

    return { hit: hitResult.hit, figureSunk, gameFinished: false };
  }

  // Runs the AI's turn in the background after the user's response has already
  // been sent. Fires one shot at a time, each preceded by a short pause and
  // followed by a broadcast, and keeps firing for as long as it keeps hitting.
  private async runAITurn(gameId: string, userId: string, boardSize: number, fleet: FleetEntry[]): Promise<void> {
    try {
      let aiTurnActive = true;
      while (aiTurnActive) {
        await new Promise((resolve) =>
          setTimeout(resolve, 200 + Math.random() * 50),
        );

        const aiMoveResult = await this.makeAIMove(gameId, boardSize, fleet);

        const userShips = await this.shipPlacementsRepository.find({
          where: { gameId, playerType: PlayerType.USER },
        });
        const aiMoves = await this.movesRepository.find({
          where: { gameId, playerType: PlayerType.AI },
        });

        const allUserShipsSunk = this.gameLogicService.areAllShipsSunk(
          userShips.map((s) => ({ positions: s.positions as Position[] })),
          aiMoves,
        );

        let turnOver = false;
        if (allUserShipsSunk) {
          await this.gamesRepository.update(gameId, {
            status: GameStatus.FINISHED,
            winnerId: null,
            finishedAt: new Date(),
          });
          await this.updateUserStats(userId, false);
          turnOver = true;
        } else if (!aiMoveResult.hit) {
          turnOver = true;
        }

        await this.broadcastGameUpdate(
          gameId,
          userId,
          { row: aiMoveResult.row, col: aiMoveResult.col, playerType: 'ai', hit: aiMoveResult.hit },
          turnOver,
        );

        aiTurnActive = !turnOver;
      }
    } catch (error) {
      console.error('AI turn failed:', error);
    }
  }

  private async broadcastGameUpdate(
    gameId: string,
    userId: string,
    lastMove: { row: number; col: number; playerType: 'user' | 'ai'; hit: boolean },
    aiTurnOver?: boolean,
  ): Promise<void> {
    if (!this.gameGateway) {
      return;
    }
    try {
      const updatedGame = await this.findOne(gameId, userId);
      this.gameGateway.emitGameUpdate(gameId, {
        ...updatedGame,
        lastMove,
        aiTurnOver,
      });
    } catch (error) {
      console.error('Failed to emit game update:', error);
    }
  }

  private async makeAIMove(
    gameId: string,
    boardSize: number,
    fleet: FleetEntry[],
  ): Promise<{ row: number; col: number; hit: boolean }> {
    const maxAttempts = 100;
    let attempts = 0;
    let move: Move | null = null;

    while (attempts < maxAttempts && !move) {
      const existingMoves = await this.movesRepository.find({
        where: { gameId, playerType: PlayerType.AI },
      });

      const availablePositions: Position[] = [];
      for (let r = 0; r < boardSize; r++) {
        for (let c = 0; c < boardSize; c++) {
          if (!existingMoves.some((m) => m.row === r && m.col === c)) {
            availablePositions.push({ row: r, col: c });
          }
        }
      }

      if (availablePositions.length === 0) {
        throw new Error('No available positions for AI move');
      }

      const userShips = await this.shipPlacementsRepository.find({
        where: { gameId, playerType: PlayerType.USER },
      });
      const mappedUserShips = userShips.map((s) => ({
        positions: s.positions as Position[],
      }));

      const { row, col } = this.selectAIMoveTarget(
        availablePositions,
        existingMoves,
        fleet,
        boardSize,
      );

      const existingMove = await this.movesRepository.findOne({
        where: {
          gameId,
          row,
          col,
          playerType: PlayerType.AI,
        },
      });

      if (existingMove) {
        attempts++;
        continue;
      }

      const hitResult = this.gameLogicService.checkHit(
        row,
        col,
        mappedUserShips,
      );

      const allAIMoves = [
        ...existingMoves,
        { row, col, hit: hitResult.hit },
      ];

      let figureSunk: string | undefined;
      let sunkShipPositions: Position[] | undefined;
      if (hitResult.hit) {
        for (const ship of userShips) {
          const positions = ship.positions as Position[];
          const wasAlreadySunk = positions.every((pos) =>
            existingMoves.some(
              (m) => m.row === pos.row && m.col === pos.col && m.hit,
            ),
          );
          if (wasAlreadySunk) {
            continue;
          }
          const allHit = positions.every((pos) =>
            allAIMoves.some(
              (m) => m.row === pos.row && m.col === pos.col && m.hit,
            ),
          );
          if (allHit) {
            figureSunk = ship.figureId;
            sunkShipPositions = positions;
            break;
          }
        }
      }

        try {
          const newMove = this.movesRepository.create({
            gameId,
            playerType: PlayerType.AI,
            row,
            col,
            hit: hitResult.hit,
            figureSunk: figureSunk || null,
          });
          move = await this.movesRepository.save(newMove);

          // If a ship was sunk, mark all adjacent cells as misses
          if (figureSunk && sunkShipPositions) {
            const allMovesIncludingCurrent = [...existingMoves, move];
            await this.markAdjacentCellsAsMisses(
              gameId,
              PlayerType.AI,
              sunkShipPositions,
              allMovesIncludingCurrent,
              boardSize,
            );
          }
        } catch (error) {
        const pgError = error as any;
        if (
          error instanceof QueryFailedError &&
          (pgError.code === '23505' ||
            pgError.driverError?.code === '23505' ||
            (pgError.message && pgError.message.includes('duplicate key')))
        ) {
          attempts++;
          await new Promise(resolve => setTimeout(resolve, 10));
          continue;
        }
        throw error;
      }
    }

    if (!move) {
      throw new Error('Failed to make AI move after maximum attempts');
    }

    return { row: move.row, col: move.col, hit: move.hit };
  }

  // Picks the AI's next target using only what an attacker could fairly
  // know — its own shot history (hit/miss/which figure that sank) and the
  // fleet's public composition, never the defender's unrevealed positions.
  //
  // - Target mode (some hit cluster isn't fully explained yet): scores every
  //   untried cell adjacent to a live cluster by how many remaining-figure
  //   placements (across every figure/orientation still in play) would cover
  //   both the cluster and that cell — i.e. "which figure could this be, and
  //   where's its next cell" — and fires at the best-supported one.
  // - Hunt mode (no live cluster): computes a probability-density map across
  //   the whole board from every possible placement of every remaining
  //   figure/orientation that doesn't contradict known hits/misses, and
  //   fires at the highest-density cell.
  private selectAIMoveTarget(
    availablePositions: Position[],
    existingMoves: Array<{ row: number; col: number; hit: boolean; figureSunk?: string | null }>,
    fleet: FleetEntry[],
    boardSize: number,
  ): Position {
    const hits = existingMoves.filter((m) => m.hit).map((m) => ({ row: m.row, col: m.col }));
    const misses = existingMoves.filter((m) => !m.hit).map((m) => ({ row: m.row, col: m.col }));
    const shotCells = [...hits, ...misses];
    const sunkFigureIds = existingMoves
      .filter((m) => m.figureSunk)
      .map((m) => m.figureSunk as string);
    const remainingFleet = this.gameLogicService.getRemainingFleet(fleet, sunkFigureIds);
    const liveClusters = this.gameLogicService.getLiveHitClusters(hits, misses, boardSize);

    if (liveClusters.length > 0) {
      const scores = this.gameLogicService.scoreTargetCandidates(
        liveClusters,
        remainingFleet,
        misses,
        shotCells,
        boardSize,
      );
      const scored = this.gameLogicService.pickHighestScoringCell(scores, availablePositions);
      if (scored) return scored;
      return this.pickUntriedClusterNeighbor(liveClusters, availablePositions, boardSize);
    }

    // No live cluster: every hit so far belongs to an already-sunk ship, so
    // exclude those ships' cells and their mandatory gap ring from hunting.
    const settledClusters = this.gameLogicService.findHitClusters(hits);
    const gapCells = settledClusters.flatMap((cluster) =>
      this.gameLogicService.getAdjacentPositionsForShip(cluster, boardSize),
    );
    const density = this.gameLogicService.computeHuntDensity(
      remainingFleet,
      [...hits, ...misses, ...gapCells],
      boardSize,
    );
    const best = this.gameLogicService.pickHighestScoringCell(density, availablePositions);
    if (best) return best;

    return availablePositions[Math.floor(Math.random() * availablePositions.length)];
  }

  // Fallback for the rare case scoring finds no consistent hypothesis at
  // all: probe the untried orthogonal neighbors of the live clusters directly.
  private pickUntriedClusterNeighbor(
    clusters: Position[][],
    availablePositions: Position[],
    boardSize: number,
  ): Position {
    const isAvailable = (row: number, col: number) =>
      availablePositions.some((p) => p.row === row && p.col === col);

    const candidates: Position[] = [];
    for (const cluster of clusters) {
      for (const cell of cluster) {
        const neighbors: Position[] = [
          { row: cell.row - 1, col: cell.col },
          { row: cell.row + 1, col: cell.col },
          { row: cell.row, col: cell.col - 1 },
          { row: cell.row, col: cell.col + 1 },
        ];
        for (const n of neighbors) {
          if (
            n.row >= 0 &&
            n.row < boardSize &&
            n.col >= 0 &&
            n.col < boardSize &&
            isAvailable(n.row, n.col) &&
            !candidates.some((c) => c.row === n.row && c.col === n.col)
          ) {
            candidates.push(n);
          }
        }
      }
    }

    if (candidates.length > 0) {
      return candidates[Math.floor(Math.random() * candidates.length)];
    }
    return availablePositions[Math.floor(Math.random() * availablePositions.length)];
  }

  private async markAdjacentCellsAsMisses(
    gameId: string,
    playerType: PlayerType,
    shipPositions: Position[],
    existingMoves: Array<{ row: number; col: number }>,
    boardSize: number,
  ): Promise<void> {
    const adjacentPositions = this.gameLogicService.getAdjacentPositionsForShip(shipPositions, boardSize);

    for (const adjPos of adjacentPositions) {
      // Skip if this position was already shot
      const alreadyShot = existingMoves.some(
        (m) => m.row === adjPos.row && m.col === adjPos.col,
      );

      if (alreadyShot) {
        continue;
      }

      // Check if move already exists (race condition)
      const existingMove = await this.movesRepository.findOne({
        where: {
          gameId,
          playerType,
          row: adjPos.row,
          col: adjPos.col,
        },
      });

      if (!existingMove) {
        try {
          const missMove = this.movesRepository.create({
            gameId,
            playerType,
            row: adjPos.row,
            col: adjPos.col,
            hit: false,
            figureSunk: null,
          });
          await this.movesRepository.save(missMove);
        } catch (error) {
          // Ignore duplicate key errors (race condition)
          const pgError = error as any;
          if (
            !(error instanceof QueryFailedError &&
              (pgError.code === '23505' ||
                pgError.driverError?.code === '23505' ||
                (pgError.message && pgError.message.includes('duplicate key'))))
          ) {
            throw error;
          }
        }
      }
    }
  }

  private async updateUserStats(userId: string, won: boolean): Promise<void> {
    const statsRepo = this.dataSource.getRepository(UserStats);
    let stats = await statsRepo.findOne({ where: { userId } });

    if (!stats) {
      stats = statsRepo.create({ userId });
    }

    stats.totalGames += 1;
    if (won) {
      stats.wins += 1;
    } else {
      stats.losses += 1;
    }
    stats.winRate = stats.totalGames > 0 ? (stats.wins / stats.totalGames) * 100 : 0;

    await statsRepo.save(stats);
  }
}
