/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { DestinationRefusedError } from '../errors/index.ts';
import { lookupHostAddresses, resolveHostAddresses } from './lookup.ts';
import { isBlockedAddress } from './module.ts';
import type { DestinationGuardOptions, IDestinationGuard } from './types.ts';

/** A guard that lets public addresses through only; its errors name neither the host nor the URL. */
export function createDestinationGuard(options: DestinationGuardOptions = {}): IDestinationGuard {
    const lookup = options.lookup ?? lookupHostAddresses;

    const assertHost: IDestinationGuard['assertHost'] = async (host, signal) => {
        let addresses: string[] = [];

        try {
            addresses = await resolveHostAddresses(host, lookup, signal);
        } catch {
            // answered below as a host without an address: the lookup's message names the host
        }

        signal.throwIfAborted();

        if (addresses.length === 0) {
            throw new DestinationRefusedError('unresolved');
        }

        const hasBlockedAddress = addresses.some((address) => isBlockedAddress(address));

        if (hasBlockedAddress) {
            throw new DestinationRefusedError('private');
        }

        return addresses;
    };

    return {
        assertHost,
        assertUrl: async (input, signal) => {
            const url = URL.parse(String(input));

            if (!url || (url.protocol !== 'http:' && url.protocol !== 'https:')) {
                throw new DestinationRefusedError('unsupported');
            }

            return assertHost(url.hostname, signal);
        },
    };
}
