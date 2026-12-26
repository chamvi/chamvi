/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { uuidv7 } from 'uuidv7';
import { EntityConflictError } from '@chamvi/errors';
import type { IEffectRepository } from '@chamvi/store';
import { RepositoryNotFoundError } from '../errors/index.ts';
import { readEffect } from './helpers.ts';
import type {
    EffectResult,
    EffectSaveOptions,
    EffectServiceContext,
    IEffectService,
} from './types.ts';

/**
 * Recorded effect results over an `IEffectRepository`: one result per
 * effect key, replaced by a later save of the same key.
 */
export class EffectService implements IEffectService {
    protected repository: IEffectRepository;

    constructor(ctx: EffectServiceContext) {
        this.repository = ctx.repository;
    }

    async findOne(key: string): Promise<EffectResult | undefined> {
        const record = await this.repository.findOneBy({ key });

        return record ? readEffect(record) : undefined;
    }

    async findOneOrFail(key: string): Promise<EffectResult> {
        const effect = await this.findOne(key);

        if (!effect) {
            throw new RepositoryNotFoundError('effects');
        }

        return effect;
    }

    async save(key: string, result: unknown, options: EffectSaveOptions = {}): Promise<EffectResult> {
        if (options.keep) {
            return this.insert(key, result);
        }

        const stored = await this.repository.transaction((repository) => repository.upsert(repository.create({
            id: uuidv7(),
            key,
            result: result ?? null,
        })));

        return readEffect(stored);
    }

    protected async insert(key: string, result: unknown): Promise<EffectResult> {
        try {
            return readEffect(await this.repository.save(this.repository.create({
                id: uuidv7(),
                key,
                result: result ?? null,
            })));
        } catch (error) {
            // another writer was first: its result stands
            if (error instanceof EntityConflictError) {
                return this.findOneOrFail(key);
            }

            throw error;
        }
    }
}
