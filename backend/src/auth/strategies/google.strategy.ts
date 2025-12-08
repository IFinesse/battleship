import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy, VerifyCallback } from 'passport-google-oauth20';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class GoogleStrategy extends PassportStrategy(Strategy, 'google') {
  constructor(private configService: ConfigService) {
    super({
      clientID: configService.get<string>('GOOGLE_CLIENT_ID')!,
      clientSecret: configService.get<string>('GOOGLE_CLIENT_SECRET')!,
      callbackURL: configService.get<string>('GOOGLE_CALLBACK_URL')!,
      scope: ['email', 'profile'],
    });
  }

  async validate(
    accessToken: string,
    refreshToken: string,
    profile: any,
    done: VerifyCallback,
  ): Promise<any> {
    try {
      const { id, name, emails, photos } = profile;
      
      if (!id || !emails || !emails[0] || !emails[0].value) {
        return done(new Error('Missing required profile information from Google'), undefined);
      }

      const email = emails[0].value;
      const displayName = name 
        ? `${name.givenName || ''} ${name.familyName || ''}`.trim() || name.displayName || email
        : email;
      const avatarUrl = photos && photos[0] ? photos[0].value : undefined;

      const user = {
        googleId: id,
        email,
        name: displayName,
        avatarUrl,
        accessToken,
      };
      
      done(null, user);
    } catch (error) {
      done(error, undefined);
    }
  }
}

