import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { User } from '../users/entities/user.entity';
import { Game } from '../games/entities/game.entity';
import { ShipPlacement } from '../games/entities/ship-placement.entity';
import { Move } from '../games/entities/move.entity';
import { UserStats } from '../users/entities/user-stats.entity';

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      useFactory: (configService: ConfigService) => {
        const databaseUrl = configService.get<string>('DATABASE_URL');

        if (databaseUrl) {
          const url = new URL(databaseUrl);
          return {
            type: 'postgres',
            host: url.hostname,
            port: parseInt(url.port, 10) || 5432,
            username: url.username,
            password: url.password,
            database: url.pathname.slice(1),
            entities: [User, Game, ShipPlacement, Move, UserStats],
            synchronize: false,
            logging: configService.get<string>('NODE_ENV') === 'development',
            retryAttempts: 5,
            retryDelay: 3000,
          };
        }

        return {
          type: 'postgres',
          url: databaseUrl,
          entities: [User, Game, ShipPlacement, Move, UserStats],
          synchronize: false,
          logging: configService.get<string>('NODE_ENV') === 'development',
        };
      },
      inject: [ConfigService],
    }),
  ],
})
export class DatabaseModule {}
