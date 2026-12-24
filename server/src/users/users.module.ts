import { Module } from '@nestjs/common';
import { AuthGateway } from './auth.gateway';
import { PointsService } from './points.service';
import { UsersService } from './users.service';

@Module({
  providers: [UsersService, PointsService, AuthGateway],
  exports: [UsersService, PointsService],
})
export class UsersModule {}
