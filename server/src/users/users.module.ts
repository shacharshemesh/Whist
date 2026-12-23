import { Module } from '@nestjs/common';
import { AuthGateway } from './auth.gateway';
import { GOOGLE_VERIFIER, googleVerifier } from './google';
import { PointsService } from './points.service';
import { UsersService } from './users.service';

@Module({
  providers: [UsersService, PointsService, AuthGateway, { provide: GOOGLE_VERIFIER, useFactory: () => googleVerifier() }],
  exports: [UsersService, PointsService],
})
export class UsersModule {}
