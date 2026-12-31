/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { ModelDefaultBody } from '@chamvi/core-kit';
import { BaseAPI } from '../base.ts';
import type { APIRequestOptions } from '../types.ts';
import type { IModelAPI, ModelDefaultWire, ModelsWire } from './types.ts';

export class ModelAPI extends BaseAPI implements IModelAPI {
    async getMany(options?: APIRequestOptions): Promise<ModelsWire> {
        return this.request<ModelsWire>({ url: '/models', method: 'GET' }, options);
    }

    async saveDefault(body: ModelDefaultBody, options?: APIRequestOptions): Promise<ModelDefaultWire> {
        return this.request<ModelDefaultWire>({
            url: '/models/default',
            method: 'PUT',
            body,
        }, options);
    }

    async deleteDefault(revision?: string, options?: APIRequestOptions): Promise<ModelDefaultWire> {
        const query = revision === undefined ? '' : `?revision=${encodeURIComponent(revision)}`;

        return this.request<ModelDefaultWire>({ url: `/models/default${query}`, method: 'DELETE' }, options);
    }
}
