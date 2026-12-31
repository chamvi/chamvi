/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AgentSettings1798710626812 implements MigrationInterface {
    name = 'AgentSettings1798710626812';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "chamvi_agent_settings" (
                "id" uuid NOT NULL,
                "agent" character varying(64) COLLATE "C" NOT NULL,
                "name" character varying(64) COLLATE "C" NOT NULL,
                "value" text NOT NULL,
                "value_type" character varying(16) NOT NULL,
                "revision" uuid NOT NULL,
                "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL,
                "updated_by" text,
                CONSTRAINT "PK_c41b773d98c72960f63447648dd" PRIMARY KEY ("id")
            )
        `);
        await queryRunner.query(`
            CREATE UNIQUE INDEX "IDX_95291286b6bd9b23cde553e8e3" ON "chamvi_agent_settings" ("agent", "name")
        `);
        await queryRunner.query(`
            ALTER TABLE "chamvi_runs"
            ADD "settings" jsonb
        `);
        // a run that started without settings keeps following the code
        await queryRunner.query(`
            UPDATE "chamvi_runs" SET "settings" = '{}' WHERE "started_at" IS NOT NULL AND "finished_at" IS NULL
        `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "chamvi_runs" DROP COLUMN "settings"
        `);
        await queryRunner.query(`
            DROP INDEX "IDX_95291286b6bd9b23cde553e8e3"
        `);
        await queryRunner.query(`
            DROP TABLE "chamvi_agent_settings"
        `);
    }
}
