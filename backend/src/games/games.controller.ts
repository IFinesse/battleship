import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  UseGuards,
  Request,
} from '@nestjs/common';
import { GamesService } from './games.service';
import { CreateGameDto } from './dto/create-game.dto';
import { PlaceShipsDto } from './dto/place-ships.dto';
import { MakeMoveDto } from './dto/make-move.dto';
import { ValidateFleetDto } from './dto/validate-fleet.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { FIGURE_CATALOG } from './figures/shapes.catalog';
import { GameLogicService } from './game-logic.service';

@Controller('games')
@UseGuards(JwtAuthGuard)
export class GamesController {
  constructor(
    private readonly gamesService: GamesService,
    private readonly gameLogicService: GameLogicService,
  ) {}

  @Get('figures')
  getFigureCatalog() {
    return FIGURE_CATALOG;
  }

  @Post('validate-fleet')
  validateFleet(@Body() validateFleetDto: ValidateFleetDto) {
    const fits = this.gameLogicService.canFleetFitBoard(
      validateFleetDto.fleet,
      validateFleetDto.boardSize,
    );
    return { fits };
  }

  @Post()
  async create(@Request() req, @Body() createGameDto: CreateGameDto) {
    return this.gamesService.create(req.user.id, createGameDto);
  }

  @Get()
  async findAll(@Request() req) {
    return this.gamesService.findAll(req.user.id);
  }

  @Get(':id')
  async findOne(@Request() req, @Param('id') id: string) {
    const game = await this.gamesService.findOne(id, req.user.id);
    return { ...game, aiTurnActive: this.gamesService.isAiTurnActive(id) };
  }

  @Post(':id/ships')
  async placeShips(
    @Request() req,
    @Param('id') id: string,
    @Body() placeShipsDto: PlaceShipsDto,
  ) {
    return this.gamesService.placeShips(id, req.user.id, placeShipsDto);
  }

  @Post(':id/move')
  async makeMove(
    @Request() req,
    @Param('id') id: string,
    @Body() makeMoveDto: MakeMoveDto,
  ) {
    return this.gamesService.makeMove(id, req.user.id, makeMoveDto);
  }
}

