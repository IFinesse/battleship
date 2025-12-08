import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtModule } from '@nestjs/jwt';
import { GamesService } from './games.service';
import { GamesController } from './games.controller';
import { Game } from './entities/game.entity';
import { ShipPlacement } from './entities/ship-placement.entity';
import { Move } from './entities/move.entity';
import { GameLogicService } from './game-logic.service';
import { GameGateway } from './game.gateway';

@Module({
  imports: [
    TypeOrmModule.forFeature([Game, ShipPlacement, Move]),
    JwtModule,
  ],
  controllers: [GamesController],
  providers: [GamesService, GameLogicService, GameGateway],
  exports: [GamesService, GameGateway],
})
export class GamesModule {}

