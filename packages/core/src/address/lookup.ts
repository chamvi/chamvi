/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { lookup as dnsLookup } from 'node:dns/promises';
import { isIP, isIPv6 } from 'node:net';
import type { LookupFunction } from 'node:net';
import type { AddressLookup } from './types.ts';

/** `dns.lookup` with every address; the signal ends the wait, not the lookup. */
export const lookupHostAddresses: AddressLookup = async (hostname, signal) => {
    signal.throwIfAborted();

    const answers = await new Promise<Array<{ address: string; family: number }>>((resolve, reject) => {
        const onAbort = () => reject(signal.reason);

        signal.addEventListener('abort', onAbort, { once: true });
        dnsLookup(hostname, { all: true, verbatim: true })
            .then(resolve, reject)
            .finally(() => signal.removeEventListener('abort', onAbort));
    });

    return answers.map((answer) => ({ address: answer.address, family: answer.family }));
};

/**
 * The addresses of `host`: an IP literal (brackets allowed) is itself, a name
 * goes through `lookup`, whose failure and empty answer are the caller's to
 * report.
 */
export async function resolveHostAddresses(host: string, lookup: AddressLookup, signal: AbortSignal): Promise<string[]> {
    const name = host.startsWith('[') && host.endsWith(']') ? host.slice(1, -1) : host;

    if (isIP(name) !== 0) {
        return [name];
    }

    return (await lookup(name, signal)).map((entry) => entry.address);
}

/**
 * A socket's lookup that answers `addresses` for any name: the connection
 * reaches only what a guard checked, without a second resolution (DNS
 * rebinding), while TLS still verifies the host name.
 */
export function pinnedLookup(addresses: readonly string[]): LookupFunction {
    const answers = addresses.map((address) => ({ address, family: isIPv6(address) ? 6 : 4 }));

    return (_hostname, options, callback) => {
        const [first] = answers;

        if (options.all || !first) {
            callback(null, answers);

            return;
        }

        callback(null, first.address, first.family);
    };
}
