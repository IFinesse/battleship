import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Game, GameStatus } from './entities/game.entity';
import { ShipPlacement, ShipType, PlayerType } from './entities/ship-placement.entity';
import { Move } from './entities/move.entity';
import { CreateGameDto } from './dto/create-game.dto';
import { PlaceShipsDto } from './dto/place-ships.dto';
import { MakeMoveDto } from './dto/make-move.dto';
import { GameLogicService } from './game-logic.service';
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

    // Save ship placements
    const shipPlacements = placeShipsDto.ships.map((ship) =>
      this.shipPlacementsRepository.create({
        gameId,
        playerType: PlayerType.USER,
        shipType: ship.shipType,
        positions: ship.positions,
      }),
    );

    await this.shipPlacementsRepository.save(shipPlacements);

    // Update game status
    game.status = GameStatus.PLACING_SHIPS;
    await this.gamesRepository.save(game);

    // If AI opponent, place AI ships automatically
    if (game.aiOpponent) {
      await this.placeAIShips(gameId);
      game.status = GameStatus.IN_PROGRESS;
      await this.gamesRepository.save(game);
    }

    return this.findOne(gameId, userId);
  }

  private async placeAIShips(gameId: string): Promise<void> {
    const aiShips = this.generateRandomShipPlacements();
    const shipPlacements = aiShips.map((ship) =>
      this.shipPlacementsRepository.create({
        gameId,
        playerType: PlayerType.AI,
        shipType: ship.shipType,
        positions: ship.positions,
      }),
    );
    await this.shipPlacementsRepository.save(shipPlacements);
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
      const size = this.gameLogicService['SHIP_SIZES'][shipType];
      let placed = false;
      let attempts = 0;

      while (!placed && attempts < 100) {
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
          ships.push({ shipType, positions });
          allPositions.push(...positions);
          placed = true;
        }
        attempts++;
      }
    }

    return ships;
  }

  async makeMove(
    gameId: string,
    userId: string,
    makeMoveDto: MakeMoveDto,
  ): Promise<{ hit: boolean; shipSunk?: ShipType; gameFinished?: boolean; winner?: string }> {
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
    if (hitResult.hit) {
      // Check if this hit sunk a ship
      for (const ship of aiShips) {
        const positions = ship.positions as Array<{ row: number; col: number }>;
        const allHit = positions.every((pos) =>
          allUserMoves.some(
            (m) => m.row === pos.row && m.col === pos.col && m.hit,
          ),
        );
        if (allHit) {
          shipSunk = ship.shipType;
          game.aiShipsSunk += 1;
          break;
        }
      }
    }

    // Save move
    const move = this.movesRepository.create({
      gameId,
      playerType: PlayerType.USER,
      row: makeMoveDto.row,
      col: makeMoveDto.col,
      hit: hitResult.hit,
      shipSunk: shipSunk || null,
    });
    await this.movesRepository.save(move);

    // Check if all AI ships are sunk
    const allAIShipsSunk = this.gameLogicService.areAllShipsSunk(
      aiShips.map((s) => ({
        shipType: s.shipType,
        positions: s.positions as Array<{ row: number; col: number }>,
      })),
      allUserMoves,
    );

    let gameFinished = false;
    let winner: string | undefined;

    if (allAIShipsSunk) {
      game.status = GameStatus.FINISHED;
      game.winnerId = userId;
      game.finishedAt = new Date();
      gameFinished = true;
      winner = 'user';
      await this.gamesRepository.save(game);
      await this.updateUserStats(userId, true);
    } else {
      // AI makes a move
      const aiMoveResult = await this.makeAIMove(gameId);
      
      // Check if AI won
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

      if (allUserShipsSunk) {
        game.status = GameStatus.FINISHED;
        game.winnerId = null; // AI won
        game.finishedAt = new Date();
        gameFinished = true;
        winner = 'ai';
        await this.gamesRepository.save(game);
        await this.updateUserStats(userId, false);
      } else {
        await this.gamesRepository.save(game);
      }
    }

    return {
      hit: hitResult.hit,
      shipSunk,
      gameFinished,
      winner,
    };
  }

  private async makeAIMove(gameId: string): Promise<{ row: number; col: number; hit: boolean }> {
    // Simple AI: random shot (can be improved with smart targeting)
    const existingMoves = await this.movesRepository.find({
      where: { gameId, playerType: PlayerType.AI },
    });

    let row: number, col: number;
    let attempts = 0;
    do {
      row = Math.floor(Math.random() * 10);
      col = Math.floor(Math.random() * 10);
      attempts++;
    } while (
      existingMoves.some((m) => m.row === row && m.col === col) &&
      attempts < 100
    );

    // Get user ship placements
    const userShips = await this.shipPlacementsRepository.find({
      where: { gameId, playerType: PlayerType.USER },
    });

    const hitResult = this.gameLogicService.checkHit(
      row,
      col,
      userShips.map((s) => ({
        shipType: s.shipType,
        positions: s.positions as Array<{ row: number; col: number }>,
      })),
    );

    // Get all AI moves to check if ship is sunk
    const allAIMoves = [
      ...existingMoves,
      { row, col, hit: hitResult.hit },
    ];

    let shipSunk: ShipType | undefined;
    if (hitResult.hit) {
      for (const ship of userShips) {
        const positions = ship.positions as Array<{ row: number; col: number }>;
        const allHit = positions.every((pos) =>
          allAIMoves.some(
            (m) => m.row === pos.row && m.col === pos.col && m.hit,
          ),
        );
        if (allHit) {
          shipSunk = ship.shipType;
          break;
        }
      }
    }

    const move = this.movesRepository.create({
      gameId,
      playerType: PlayerType.AI,
      row,
      col,
      hit: hitResult.hit,
      shipSunk: shipSunk || null,
    });
    await this.movesRepository.save(move);

    return { row, col, hit: hitResult.hit };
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

