import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  ManyToOne,
  OneToMany,
  JoinColumn,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';
import { ShipPlacement } from './ship-placement.entity';
import { Move } from './move.entity';
import { FleetEntry } from '../figures/figure.types';

export enum GameStatus {
  WAITING = 'waiting',
  PLACING_SHIPS = 'placing_ships',
  IN_PROGRESS = 'in_progress',
  FINISHED = 'finished',
}

@Entity('games')
export class Game {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column({ name: 'user_id' })
  userId: string;

  @Column({ name: 'ai_opponent', default: true })
  aiOpponent: boolean;

  @Column({ name: 'board_size', default: 10 })
  boardSize: number;

  @Column({ type: 'jsonb', default: () => "'[]'" })
  fleet: FleetEntry[];

  @Column({
    type: 'varchar',
    default: GameStatus.WAITING,
  })
  status: GameStatus;

  @ManyToOne(() => User, { nullable: true })
  @JoinColumn({ name: 'winner_id' })
  winner: User;

  @Column({ name: 'winner_id', nullable: true })
  winnerId: string | null;

  @Column({ name: 'user_ships_sunk', default: 0 })
  userShipsSunk: number;

  @Column({ name: 'ai_ships_sunk', default: 0 })
  aiShipsSunk: number;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @Column({ name: 'finished_at', nullable: true })
  finishedAt: Date;

  @OneToMany(() => ShipPlacement, (placement) => placement.game)
  shipPlacements: ShipPlacement[];

  @OneToMany(() => Move, (move) => move.game)
  moves: Move[];
}

