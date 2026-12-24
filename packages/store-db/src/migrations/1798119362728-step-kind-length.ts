/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { MigrationInterface, QueryRunner } from 'typeorm';

export class StepKindLength1798119362728 implements MigrationInterface {
    name = 'StepKindLength1798119362728';

    // Edited: the generated statements drop `kind` and add it again as NOT NULL,
    // which fails on a table that holds steps. The type is altered in place, so
    // every row keeps its kind.
    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "chamvi_steps"
            ALTER COLUMN "kind" TYPE character varying(16)
        `);
    }

    /** Refused by the database (nothing changes) while a step's kind is longer than 8 characters (`compaction`). */
    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "chamvi_steps"
            ALTER COLUMN "kind" TYPE character varying(8)
        `);
    }
}
