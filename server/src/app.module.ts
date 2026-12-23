import { Module } from '@nestjs/common';
import { DatabaseModule } from './database/database.module';
import { RoomsModule } from './rooms/rooms.module';

@Module({ imports: [DatabaseModule, RoomsModule] })
export class AppModule {}
