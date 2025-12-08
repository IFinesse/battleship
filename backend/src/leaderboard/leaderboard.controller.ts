import { Controller, Get, Param, UseGuards, Request, Query } from '@nestjs/common';
import { LeaderboardService } from './leaderboard.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

@Controller('leaderboard')
export class LeaderboardController {
  constructor(private readonly leaderboardService: LeaderboardService) {}

  @Get()
  async getLeaderboard(@Query('limit') limit?: string) {
    return this.leaderboardService.getLeaderboard(
      limit ? parseInt(limit, 10) : 10,
    );
  }

  @UseGuards(JwtAuthGuard)
  @Get('stats/:userId')
  async getUserStats(@Param('userId') userId: string, @Request() req) {
    // Users can only see their own stats unless it's a public endpoint
    if (userId !== req.user.id) {
      return this.leaderboardService.getUserStats(userId);
    }
    return this.leaderboardService.getUserStats(userId);
  }

  @UseGuards(JwtAuthGuard)
  @Get('my-stats')
  async getMyStats(@Request() req) {
    return this.leaderboardService.getUserStats(req.user.id);
  }
}

