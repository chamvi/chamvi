/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { ModelDefaultBody, ModelDefaultView, ModelsView } from '@chamvi/core-kit';
import type { APIRequestOptions, Wire } from '../types.ts';

/** `GET /models`: the providers, the default model and the agents with a stored one. */
export type ModelsWire = Wire<ModelsView>;

export type ModelDefaultWire = Wire<ModelDefaultView>;

/** Every call needs `chamvi_agent_write` for every agent. */
export interface IModelAPI {
    getMany(options?: APIRequestOptions): Promise<ModelsWire>;
    /** `PUT /models/default`; 409 `agent_setting_changed` when it was changed since it was read. */
    saveDefault(body: ModelDefaultBody, options?: APIRequestOptions): Promise<ModelDefaultWire>;
    /** `DELETE /models/default`: the one read at `revision`. */
    deleteDefault(revision?: string, options?: APIRequestOptions): Promise<ModelDefaultWire>;
}
