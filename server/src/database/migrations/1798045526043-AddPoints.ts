import type { MigrationInterface, QueryRunner } from "typeorm";

export class AddPoints1798045526043 implements MigrationInterface {
    name = 'AddPoints1798045526043'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "points" (
                "game_id" uuid NOT NULL,
                "user_id" uuid NOT NULL,
                "reason" character varying(10) NOT NULL,
                "points" integer NOT NULL,
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "PK_points" PRIMARY KEY ("game_id", "user_id", "reason")
            )
        `);
        await queryRunner.query(`
            CREATE INDEX "IDX_points_user" ON "points" ("user_id")
        `);
        await queryRunner.query(`
            ALTER TABLE "points"
            ADD CONSTRAINT "FK_points_user" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION
        `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "points" DROP CONSTRAINT "FK_points_user"
        `);
        await queryRunner.query(`
            DROP INDEX "public"."IDX_points_user"
        `);
        await queryRunner.query(`
            DROP TABLE "points"
        `);
    }

}
