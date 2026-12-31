/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { asApiError } from '@chamvi/http-kit';
import type { ApiError, MeWire, ModelsWire } from '@chamvi/http-kit';
import { computed, shallowRef } from 'vue';
import type { AppContext } from '../context/types.ts';
import type { IModelsState } from './types.ts';

/** What one principal was answered: nothing of it counts for the next one who signs in. */
type Answer = {
    principal: MeWire | undefined;
    view?: ModelsWire;
    error?: ApiError;
};

export function createModelsState({ client, session }: Pick<AppContext, 'client' | 'session'>): IModelsState {
    const last = shallowRef<Answer>();
    const answer = computed(() => (last.value?.principal === session.principal.value ? last.value : undefined));
    let running: { principal: MeWire | undefined; done: Promise<void> } | undefined;

    async function read(principal: MeWire | undefined): Promise<void> {
        let next: Answer;

        try {
            next = { principal, view: await client.model.getMany() };
        } catch (e) {
            const error = asApiError(e);

            // a failure other than a refusal keeps what was read
            next = {
                principal, 
                error, 
                ...(error.status !== 403 && { view: answer.value?.view }), 
            };
        }

        if (!(session.principal.value === principal)) {
            return;
        }

        last.value = next;
        running = undefined;
    }

    return {
        view: computed(() => answer.value?.view),
        error: computed(() => answer.value?.error),
        async refresh() {
            const principal = session.principal.value;

            if (answer.value?.error?.status === 403) {
                return;
            }

            if (!running || running.principal !== principal) {
                running = { principal, done: read(principal) };
            }

            await running.done;
        },
    };
}
