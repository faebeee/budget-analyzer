import { MigrationInterface, QueryRunner } from "typeorm";

export class AddIsYearlyToTransaction1792407724083 implements MigrationInterface {
  name = 'AddIsYearlyToTransaction1792407724083'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "transaction" ADD "isYearly" boolean NOT NULL DEFAULT false`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "transaction" DROP COLUMN "isYearly"`);
  }

}
