/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { MigrationInterface } from 'typeorm';
import { MigrationBaseline } from 'typeorm-extension';

/** A baseline class named `name` standing in for `legacy`, whose `up` must not run: the specs adopt it. */
export function adoptedBaseline(name: string, legacy: Array<new () => MigrationInterface>): new () => MigrationInterface {
    return class extends MigrationBaseline {
        static override readonly legacy = legacy;

        name = name;

        async up(): Promise<void> {
            throw new Error('an adopted baseline never runs');
        }
    };
}
