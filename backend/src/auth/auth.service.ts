import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { UsersService } from '../users/users.service';

@Injectable()
export class AuthService {
  constructor(
    private usersService: UsersService,
    private jwtService: JwtService,
  ) {}

  async validateUser(userData: {
    googleId: string;
    email: string;
    name: string;
    avatarUrl?: string;
  }) {
    let user = await this.usersService.findByGoogleId(userData.googleId);

    if (!user) {
      user = await this.usersService.findByEmail(userData.email);
      if (user) {
        // Link Google account to existing user
        user = await this.usersService.update(user.id, {
          googleId: userData.googleId,
          avatarUrl: userData.avatarUrl,
        });
      } else {
        // Create new user
        user = await this.usersService.create(userData);
      }
    }

    return user;
  }

  async login(user: any) {
    const payload = { email: user.email, sub: user.id };
    return {
      access_token: this.jwtService.sign(payload),
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        avatarUrl: user.avatarUrl,
      },
    };
  }
}

