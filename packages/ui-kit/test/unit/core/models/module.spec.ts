/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { ApiError } from '@chamvi/http-kit';
import type { MeWire, ModelsWire } from '@chamvi/http-kit';
import {
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import { shallowRef } from 'vue';
import { createModelsState } from '../../../../src/core/models/module.ts';
import type { AppContext } from '../../../../src/core/context/types.ts';

const VIEW: ModelsWire = {
    providers: [], 
    default: {}, 
    agents: [], 
};

function create(getMany: () => Promise<ModelsWire>) {
    const principal = shallowRef<MeWire | undefined>({ id: 'a', kind: 'token' });
    const models = createModelsState({ client: { model: { getMany } }, session: { principal } } as unknown as AppContext);

    return { models, principal };
}

describe('createModelsState', () => {
    it('joins the read in progress and reads again after it', async () => {
        const getMany = vi.fn(async () => VIEW);
        const { models } = create(getMany);

        await Promise.all([models.refresh(), models.refresh()]);
        expect(getMany).toHaveBeenCalledTimes(1);
        expect(models.view.value).toBe(VIEW);
        await models.refresh();
        expect(getMany).toHaveBeenCalledTimes(2);
    });

    it('keeps what it read over a failure, drops it on a refusal and then asks no more', async () => {
        const getMany = vi.fn(async () => VIEW);
        const { models } = create(getMany);

        await models.refresh();
        getMany.mockRejectedValueOnce(new ApiError(503, 'database_unavailable', 'down'));
        await models.refresh();
        expect(models.view.value).toBe(VIEW);
        expect(models.error.value?.status).toBe(503);
        getMany.mockRejectedValueOnce(new ApiError(403, 'forbidden', 'no'));
        await models.refresh();
        await models.refresh();
        expect(models.view.value).toBeUndefined();
        expect(getMany).toHaveBeenCalledTimes(3);
    });

    it('holds nothing of the principal before, not even an answer that comes late', async () => {
        const first = Promise.withResolvers<ModelsWire>();
        const second = Promise.withResolvers<ModelsWire>();
        const { models, principal } = create(vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise));
        const late = models.refresh();

        principal.value = { id: 'b', kind: 'token' };

        const own = models.refresh();

        first.resolve(VIEW);
        await late;
        expect(models.view.value).toBeUndefined();
        second.resolve(VIEW);
        await own;
        expect(models.view.value).toBe(VIEW);
        principal.value = { id: 'c', kind: 'token' };
        expect(models.view.value).toBeUndefined();
    });
});
