/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { createDestinationGuard } from '@chamvi/core';
import type { IDestinationGuard } from '@chamvi/core';
import { describe, expect, it } from 'vitest';
import {
    AppToken,
    ModuleName,
    configModule,
    connectionDestinationGuard,
} from '@chamvi/app';
import type { IModule } from '@chamvi/app';
import { buildModuleHarness } from '@chamvi/app/testing';

const { signal } = new AbortController();

/** The guard a module gets in its `setup`, after `contributed` registered its own. */
async function guardOf(env: Record<string, string>, contributed?: IDestinationGuard): Promise<IDestinationGuard | undefined> {
    let guard: IDestinationGuard | undefined;
    const consumer: IModule = {
        name: 'test:consumer',
        dependencies: [ModuleName.CONFIG, 'test:guard'],
        setup: async (container) => {
            guard = connectionDestinationGuard(container);
        },
    };
    const contributor: IModule = {
        name: 'test:guard',
        setup: async (container) => {
            if (contributed) {
                container.register(AppToken.DESTINATION_GUARD, { useValue: contributed });
            }
        },
    };
    const harness = buildModuleHarness({ env, modules: [configModule(), contributor, consumer] });

    try {
        await harness.application.setup();
    } finally {
        await harness.stop();
    }

    return guard;
}

describe('connectionDestinationGuard', () => {
    it('returns a guard by default that refuses a private address', async () => {
        const guard = await guardOf({});

        await expect(guard?.assertHost('127.0.0.1', signal)).rejects.toMatchObject({ code: 'destination_refused', reason: 'private' });
        await expect(guard?.assertHost('93.184.216.34', signal)).resolves.toEqual(['93.184.216.34']);
    });

    it('returns the registered AppToken.DESTINATION_GUARD when one is contributed', async () => {
        const contributed = createDestinationGuard();

        expect(await guardOf({}, contributed)).toBe(contributed);
    });

    it('returns undefined with CONNECTIONS_ALLOW_PRIVATE=true, also with a contributed guard', async () => {
        expect(await guardOf({ CONNECTIONS_ALLOW_PRIVATE: 'true' })).toBeUndefined();
        expect(await guardOf({ CONNECTIONS_ALLOW_PRIVATE: 'true' }, createDestinationGuard())).toBeUndefined();
    });
});
