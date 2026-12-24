/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { ConflictError } from '@chamvi/errors';
import { InvalidAgentDefinitionError } from '../../../errors/index.ts';

/** Saving needs the keyring when it seals or creates: its absence is a refusal naming the variable, not a 500. */
export async function refuseWithoutKeyring<T>(run: () => Promise<T>): Promise<T> {
    try {
        return await run();
    } catch (error) {
        if (error instanceof InvalidAgentDefinitionError) {
            // the keyring's messages name the variable and an entry index, never a value
            throw new ConflictError({ message: error.message });
        }

        throw error;
    }
}
