import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { UserStats } from '../users/entities/user-stats.entity';
import { User } from '../users/entities/user.entity';

@Injectable()
export class LeaderboardService {
  constructor(
    @InjectRepository(UserStats)
    private userStatsRepository: Repository<UserStats>,
    @InjectRepository(User)
    private usersRepository: Repository<User>,
  ) {}

  async getLeaderboard(limit: number = 10) {
    const stats = await this.userStatsRepository
      .createQueryBuilder('stats')
      .leftJoinAndSelect('stats.user', 'user')
      .where('stats.totalGames > 0')
      .orderBy('stats.winRate', 'DESC')
      .addOrderBy('stats.wins', 'DESC')
      .limit(limit)
      .getMany();

    return stats.map((stat) => ({
      userId: stat.userId,
      name: stat.user.name,
      email: stat.user.email,
      avatarUrl: stat.user.avatarUrl,
      totalGames: stat.totalGames,
      wins: stat.wins,
      losses: stat.losses,
      winRate: parseFloat(stat.winRate.toString()),
    }));
  }

  async getUserStats(userId: string) {
    const stats = await this.userStatsRepository.findOne({
      where: { userId },
      relations: ['user'],
    });

    if (!stats) {
      return {
        userId,
        totalGames: 0,
        wins: 0,
        losses: 0,
        winRate: 0,
      };
    }

    return {
      userId: stats.userId,
      name: stats.user.name,
      email: stats.user.email,
      avatarUrl: stats.user.avatarUrl,
      totalGames: stats.totalGames,
      wins: stats.wins,
      losses: stats.losses,
      winRate: parseFloat(stats.winRate.toString()),
    };
  }
}

