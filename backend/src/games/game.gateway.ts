import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  OnGatewayConnection,
  OnGatewayDisconnect,
  MessageBody,
  ConnectedSocket,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { UseGuards } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { GamesService } from './games.service';

@WebSocketGateway({
  cors: {
    origin: process.env.FRONTEND_URL || 'http://localhost:3000',
    credentials: true,
  },
})
export class GameGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  constructor(
    private gamesService: GamesService,
    private jwtService: JwtService,
  ) {
    this.gamesService.setGateway(this);
  }

  async handleConnection(client: Socket) {
    try {
      const token = client.handshake.auth.token || client.handshake.headers.authorization?.split(' ')[1];
      if (token) {
        const payload = this.jwtService.verify(token);
        client.data.userId = payload.sub;
      }
    } catch (error) {
      client.disconnect();
    }
  }

  handleDisconnect(client: Socket) {
    // Cleanup if needed
  }

  @SubscribeMessage('join-game')
  async handleJoinGame(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { gameId: string },
  ) {
    if (!client.data.userId) {
      return { error: 'Unauthorized' };
    }

    client.join(`game-${data.gameId}`);
    return { success: true, gameId: data.gameId };
  }

  @SubscribeMessage('leave-game')
  async handleLeaveGame(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { gameId: string },
  ) {
    client.leave(`game-${data.gameId}`);
    return { success: true };
  }

  async emitGameUpdate(gameId: string, gameData: any) {
    this.server.to(`game-${gameId}`).emit('game-update', gameData);
  }
}

