import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { Game } from './game.entity';

export enum ShipType {
  CARRIER = 'carrier',
  BATTLESHIP = 'battleship',
  CRUISER = 'cruiser',
  SUBMARINE = 'submarine',
  DESTROYER = 'destroyer',
}

export enum PlayerType {
  USER = 'user',
  AI = 'ai',
}

@Entity('ship_placements')
export class ShipPlacement {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => Game, (game) => game.shipPlacements, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'game_id' })
  game: Game;

  @Column({ name: 'game_id' })
  gameId: string;

  @Column({ name: 'player_type', type: 'varchar' })
  playerType: PlayerType;

  @Column({ name: 'ship_type', type: 'varchar' })
  shipType: ShipType;

  @Column({ type: 'jsonb' })
  positions: Array<{ row: number; col: number }>;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}

