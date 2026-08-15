import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, QueryFailedError } from 'typeorm';
import { Game, GameStatus } from './entities/game.entity';
import { ShipPlacement, ShipType, PlayerType } from './entities/ship-placement.entity';
import { Move } from './entities/move.entity';
import { CreateGameDto } from './dto/create-game.dto';
import { PlaceShipsDto } from './dto/place-ships.dto';
import { MakeMoveDto } from './dto/make-move.dto';
import { GameLogicService, SHIP_SIZES } from './game-logic.service';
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

    // Validate all ship placements
    const allPositions: Array<{ row: number; col: number }> = [];
    const requiredShips = [
      ShipType.CARRIER,
      ShipType.BATTLESHIP,
      ShipType.CRUISER,
      ShipType.SUBMARINE,
      ShipType.DESTROYER,
    ];

    const placedShipTypes = placeShipsDto.ships.map((s) => s.shipType);
    for (const requiredShip of requiredShips) {
      if (!placedShipTypes.includes(requiredShip)) {
        throw new BadRequestException(`Missing ship: ${requiredShip}`);
      }
    }

    for (const ship of placeShipsDto.ships) {
      const validation = this.gameLogicService.validateShipPlacement(
        ship.shipType,
        ship.positions,
        allPositions,
      );

      if (!validation.valid) {
        throw new BadRequestException(
          `Invalid placement for ${ship.shipType}: ${validation.error}`,
        );
      }

      allPositions.push(...ship.positions);
    }

    try {
      // Save ship placements using insert to avoid relation issues
      const shipPlacementsData = placeShipsDto.ships.map((ship) => ({
        gameId: gameId,
        playerType: PlayerType.USER,
        shipType: ship.shipType,
        positions: ship.positions,
      }));

      await this.shipPlacementsRepository.insert(shipPlacementsData);

      // Update game status
      await this.gamesRepository.update(gameId, {
        status: GameStatus.PLACING_SHIPS,
      });

      // If AI opponent, place AI ships automatically
      if (game.aiOpponent) {
        try {
          await this.placeAIShips(gameId);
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

  private async placeAIShips(gameId: string): Promise<void> {
    const aiShips = this.generateRandomShipPlacements();
    
    if (aiShips.length !== 5) {
      throw new Error(`Failed to generate all AI ships. Generated ${aiShips.length} instead of 5`);
    }

    const shipPlacementsData = aiShips.map((ship) => ({
      gameId: gameId,
      playerType: PlayerType.AI,
      shipType: ship.shipType,
      positions: ship.positions,
    }));

    await this.shipPlacementsRepository.insert(shipPlacementsData);
  }

  private generateRandomShipPlacements(): Array<{
    shipType: ShipType;
    positions: Array<{ row: number; col: number }>;
  }> {
    const ships: Array<{
      shipType: ShipType;
      positions: Array<{ row: number; col: number }>;
    }> = [];
    const allPositions: Array<{ row: number; col: number }> = [];

    const shipTypes: ShipType[] = [
      ShipType.CARRIER,
      ShipType.BATTLESHIP,
      ShipType.CRUISER,
      ShipType.SUBMARINE,
      ShipType.DESTROYER,
    ];

    for (const shipType of shipTypes) {
      const size = SHIP_SIZES[shipType];
      let placed = false;
      let attempts = 0;
      const maxAttempts = 1000;

      while (!placed && attempts < maxAttempts) {
        const horizontal = Math.random() > 0.5;
        const row = Math.floor(Math.random() * 10);
        const col = Math.floor(Math.random() * 10);

        const positions: Array<{ row: number; col: number }> = [];
        let valid = true;

        for (let i = 0; i < size; i++) {
          const pos = horizontal
            ? { row, col: col + i }
            : { row: row + i, col };

          if (
            pos.row >= 10 ||
            pos.col >= 10 ||
            allPositions.some((p) => p.row === pos.row && p.col === pos.col)
          ) {
            valid = false;
            break;
          }
          positions.push(pos);
        }

        if (valid) {
          const validation = this.gameLogicService.validateShipPlacement(
            shipType,
            positions,
            allPositions,
          );
          if (validation.valid) {
            ships.push({ shipType, positions });
            allPositions.push(...positions);
            placed = true;
          }
        }
        attempts++;
      }

      if (!placed) {
        throw new Error(`Failed to place ${shipType} after ${maxAttempts} attempts`);
      }
    }

    return ships;
  }

  async makeMove(
    gameId: string,
    userId: string,
    makeMoveDto: MakeMoveDto,
  ): Promise<{ hit: boolean; shipSunk?: ShipType; gameFinished?: boolean; winner?: string }> {
    if (this.aiTurnLocks.has(gameId)) {
      throw new BadRequestException("Please wait for the AI's turn to finish");
    }

    const game = await this.findOne(gameId, userId);

    if (game.status !== GameStatus.IN_PROGRESS) {
      throw new BadRequestException('Game is not in progress');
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
      aiShips.map((s) => ({
        shipType: s.shipType,
        positions: s.positions as Array<{ row: number; col: number }>,
      })),
    );

    // Get all user moves to check if ship is sunk
    const userMoves = await this.movesRepository.find({
      where: { gameId, playerType: PlayerType.USER },
    });

    const allUserMoves = [
      ...userMoves,
      { row: makeMoveDto.row, col: makeMoveDto.col, hit: hitResult.hit },
    ];

    let shipSunk: ShipType | undefined;
    let sunkShipPositions: Array<{ row: number; col: number }> | undefined;
    if (hitResult.hit) {
      // Check if this hit sunk a ship (must not have already been sunk by a previous move)
      for (const ship of aiShips) {
        const positions = ship.positions as Array<{ row: number; col: number }>;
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
          shipSunk = ship.shipType;
          sunkShipPositions = positions;
          game.aiShipsSunk += 1;
          break;
        }
      }
    }

    // Save move - handle race condition where duplicate request tries to insert same move
    let move: Move;
    let isDuplicate = false;
    try {
      move = this.movesRepository.create({
        gameId,
        playerType: PlayerType.USER,
        row: makeMoveDto.row,
        col: makeMoveDto.col,
        hit: hitResult.hit,
        shipSunk: shipSunk || null,
      });
      await this.movesRepository.save(move);

      // If a ship was sunk, mark all adjacent cells as misses
      if (shipSunk && sunkShipPositions) {
        const allMovesIncludingCurrent = [...userMoves, move];
        await this.markAdjacentCellsAsMisses(
          gameId,
          PlayerType.USER,
          sunkShipPositions,
          allMovesIncludingCurrent,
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
              shipSunk: shipSunk || undefined,
              gameFinished: currentGame.status === GameStatus.FINISHED,
              winner: currentGame.status === GameStatus.FINISHED 
                ? (currentGame.winnerId === userId ? 'user' : 'ai')
                : undefined,
            };
          }
        }

        move = existingMove;
        hitResult.hit = existingMove.hit;
        shipSunk = existingMove.shipSunk || undefined;
        isDuplicate = true;
        
        // Wait a bit for the other request to finish processing
        await new Promise(resolve => setTimeout(resolve, 100));
        
        // Reload game to get current state (other request should have updated it)
        let currentGame = await this.findOne(gameId, userId);
        if (currentGame.status === GameStatus.FINISHED) {
          return {
            hit: existingMove.hit,
            shipSunk: existingMove.shipSunk || undefined,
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
          aiShipsFresh.map((s) => ({
            shipType: s.shipType,
            positions: s.positions as Array<{ row: number; col: number }>,
          })),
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
            shipSunk: existingMove.shipSunk || undefined,
            gameFinished: true,
            winner: 'user',
          };
        }
        
        // Reload one more time to get latest state after potential AI move
        currentGame = await this.findOne(gameId, userId);
        return {
          hit: existingMove.hit,
          shipSunk: existingMove.shipSunk || undefined,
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
      aiShips.map((s) => ({
        shipType: s.shipType,
        positions: s.positions as Array<{ row: number; col: number }>,
      })),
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

      return { hit: hitResult.hit, shipSunk, gameFinished: true, winner: 'user' };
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
      this.runAITurn(gameId, userId).finally(() => {
        this.aiTurnLocks.delete(gameId);
      });
    }
    // else: user hit but didn't sink the fleet — they shoot again, AI doesn't move.

    return { hit: hitResult.hit, shipSunk, gameFinished: false };
  }

  // Runs the AI's turn in the background after the user's response has already
  // been sent. Fires one shot at a time, each preceded by a short pause and
  // followed by a broadcast, and keeps firing for as long as it keeps hitting.
  private async runAITurn(gameId: string, userId: string): Promise<void> {
    try {
      let aiTurnActive = true;
      while (aiTurnActive) {
        await new Promise((resolve) =>
          setTimeout(resolve, 800 + Math.random() * 200),
        );

        const aiMoveResult = await this.makeAIMove(gameId);

        const userShips = await this.shipPlacementsRepository.find({
          where: { gameId, playerType: PlayerType.USER },
        });
        const aiMoves = await this.movesRepository.find({
          where: { gameId, playerType: PlayerType.AI },
        });

        const allUserShipsSunk = this.gameLogicService.areAllShipsSunk(
          userShips.map((s) => ({
            shipType: s.shipType,
            positions: s.positions as Array<{ row: number; col: number }>,
          })),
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

  private async makeAIMove(gameId: string): Promise<{ row: number; col: number; hit: boolean }> {
    const maxAttempts = 100;
    let attempts = 0;
    let move: Move | null = null;

    while (attempts < maxAttempts && !move) {
      const existingMoves = await this.movesRepository.find({
        where: { gameId, playerType: PlayerType.AI },
      });

      const availablePositions: Array<{ row: number; col: number }> = [];
      for (let r = 0; r < 10; r++) {
        for (let c = 0; c < 10; c++) {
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
        shipType: s.shipType,
        positions: s.positions as Array<{ row: number; col: number }>,
      }));

      const { row, col } = this.selectAIMoveTarget(
        availablePositions,
        existingMoves,
        mappedUserShips,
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

      let shipSunk: ShipType | undefined;
      let sunkShipPositions: Array<{ row: number; col: number }> | undefined;
      if (hitResult.hit) {
        for (const ship of userShips) {
          const positions = ship.positions as Array<{ row: number; col: number }>;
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
            shipSunk = ship.shipType;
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
            shipSunk: shipSunk || null,
          });
          move = await this.movesRepository.save(newMove);

          // If a ship was sunk, mark all adjacent cells as misses
          if (shipSunk && sunkShipPositions) {
            const allMovesIncludingCurrent = [...existingMoves, move];
            await this.markAdjacentCellsAsMisses(
              gameId,
              PlayerType.AI,
              sunkShipPositions,
              allMovesIncludingCurrent,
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

  // Picks the AI's next target: hunts randomly until it lands a hit, then
  // homes in on the damaged ship's neighboring cells (and, once two hits
  // reveal the ship's orientation, follows that line) instead of firing
  // blindly across the whole board.
  private selectAIMoveTarget(
    availablePositions: Array<{ row: number; col: number }>,
    existingMoves: Array<{ row: number; col: number; hit: boolean }>,
    userShips: Array<{ shipType: ShipType; positions: Array<{ row: number; col: number }> }>,
  ): { row: number; col: number } {
    const isAvailable = (row: number, col: number) =>
      availablePositions.some((p) => p.row === row && p.col === col);

    const damagedShips = userShips
      .map((ship) => ({
        hits: ship.positions.filter((pos) =>
          existingMoves.some(
            (m) => m.row === pos.row && m.col === pos.col && m.hit,
          ),
        ),
        size: ship.positions.length,
      }))
      .filter(({ hits, size }) => hits.length > 0 && hits.length < size);

    for (const { hits } of damagedShips) {
      if (hits.length >= 2) {
        // Orientation is known: extend the line from both ends.
        const sameRow = hits.every((h) => h.row === hits[0].row);
        let candidates: Array<{ row: number; col: number }> = [];

        if (sameRow) {
          const row = hits[0].row;
          const cols = hits.map((h) => h.col);
          candidates = [
            { row, col: Math.min(...cols) - 1 },
            { row, col: Math.max(...cols) + 1 },
          ];
        } else {
          const col = hits[0].col;
          const rows = hits.map((h) => h.row);
          candidates = [
            { row: Math.min(...rows) - 1, col },
            { row: Math.max(...rows) + 1, col },
          ];
        }

        candidates = candidates.filter(
          (c) => c.row >= 0 && c.row < 10 && c.col >= 0 && c.col < 10 && isAvailable(c.row, c.col),
        );
        if (candidates.length > 0) {
          return candidates[Math.floor(Math.random() * candidates.length)];
        }
      } else {
        // Single hit, orientation unknown yet: try the four neighbors.
        const hit = hits[0];
        const candidates = [
          { row: hit.row - 1, col: hit.col },
          { row: hit.row + 1, col: hit.col },
          { row: hit.row, col: hit.col - 1 },
          { row: hit.row, col: hit.col + 1 },
        ].filter(
          (c) => c.row >= 0 && c.row < 10 && c.col >= 0 && c.col < 10 && isAvailable(c.row, c.col),
        );
        if (candidates.length > 0) {
          return candidates[Math.floor(Math.random() * candidates.length)];
        }
      }
    }

    // No damaged ship to pursue (or its neighbors are all already shot): hunt randomly.
    return availablePositions[Math.floor(Math.random() * availablePositions.length)];
  }

  private async markAdjacentCellsAsMisses(
    gameId: string,
    playerType: PlayerType,
    shipPositions: Array<{ row: number; col: number }>,
    existingMoves: Array<{ row: number; col: number }>,
  ): Promise<void> {
    const adjacentPositions = this.gameLogicService.getAdjacentPositionsForShip(shipPositions);
    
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
            shipSunk: null,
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

