import { Module } from '@nestjs/common';
import { AuthGateway } from './auth.gateway';
import { UsersService } from './users.service';

@Module({ providers: [UsersService, AuthGateway], exports: [UsersService] })
export class UsersModule {}
