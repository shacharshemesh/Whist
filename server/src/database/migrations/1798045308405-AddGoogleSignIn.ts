import type { MigrationInterface, QueryRunner } from "typeorm";

export class AddGoogleSignIn1798045308405 implements MigrationInterface {
    name = 'AddGoogleSignIn1798045308405'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "users"
            ADD "google_id" character varying(255)
        `);
        await queryRunner.query(`
            ALTER TABLE "users"
            ADD CONSTRAINT "UQ_users_google" UNIQUE ("google_id")
        `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "users" DROP CONSTRAINT "UQ_users_google"
        `);
        await queryRunner.query(`
            ALTER TABLE "users" DROP COLUMN "google_id"
        `);
    }

}
