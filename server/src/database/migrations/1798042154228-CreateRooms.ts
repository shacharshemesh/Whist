import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateRooms1798042154228 implements MigrationInterface {
  name = 'CreateRooms1798042154228';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "rooms" (
        "code" character(5) NOT NULL,
        "player_count" smallint NOT NULL,
        "total_hands" smallint NOT NULL,
        "host_id" character(64),
        "seats" jsonb NOT NULL,
        "game" jsonb,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_rooms" PRIMARY KEY ("code")
      )`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "rooms"`);
  }
}
