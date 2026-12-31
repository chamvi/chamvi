/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { MemoryAgentSettingRepository, MemoryRegistry } from '@chamvi/store-memory';
import { describeAgentSettingRepositoryContract } from '@chamvi/test-kit';

describeAgentSettingRepositoryContract({
    name: 'memory',
    async create() {
        return new MemoryAgentSettingRepository({ registry: new MemoryRegistry() });
    },
});
