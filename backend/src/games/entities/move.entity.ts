import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Unique,
} from 'typeorm';
import { Game } from './game.entity';
import { PlayerType } from './ship-placement.entity';

@Entity('moves')
@Unique(['gameId', 'playerType', 'row', 'col'])
export class Move {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => Game, (game) => game.moves, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'game_id' })
  game: Game;

  @Column({ name: 'game_id' })
  gameId: string;

  @Column({ name: 'player_type', type: 'varchar' })
  playerType: PlayerType;

  @Column({ type: 'int' })
  row: number;

  @Column({ type: 'int' })
  col: number;

  @Column({ type: 'boolean' })
  hit: boolean;

  @Column({ name: 'figure_sunk', nullable: true, type: 'varchar', length: 64 })
  figureSunk: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}

