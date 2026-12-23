import { Module } from '@nestjs/common';
import { AuthGateway } from './auth.gateway';
import { GOOGLE_VERIFIER, googleVerifier } from './google';
import { UsersService } from './users.service';

@Module({
  providers: [UsersService, AuthGateway, { provide: GOOGLE_VERIFIER, useFactory: () => googleVerifier() }],
  exports: [UsersService],
})
export class UsersModule {}
