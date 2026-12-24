import type { MigrationInterface, QueryRunner } from "typeorm";

export class RemoveGoogleSignIn1798120926233 implements MigrationInterface {
    name = 'RemoveGoogleSignIn1798120926233'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "users" DROP CONSTRAINT "UQ_users_google"
        `);
        await queryRunner.query(`
            ALTER TABLE "users" DROP COLUMN "google_id"
        `);
        await queryRunner.query(`
            ALTER TABLE "users"
            ALTER COLUMN "password_hash"
            SET NOT NULL
        `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "users"
            ALTER COLUMN "password_hash" DROP NOT NULL
        `);
        await queryRunner.query(`
            ALTER TABLE "users"
            ADD "google_id" character varying(255)
        `);
        await queryRunner.query(`
            ALTER TABLE "users"
            ADD CONSTRAINT "UQ_users_google" UNIQUE ("google_id")
        `);
    }

}
