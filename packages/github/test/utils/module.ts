/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { createServer } from 'node:net';
import { createDestinationGuard } from '@chamvi/core';
import type { IClock, IDestinationGuard } from '@chamvi/core';
import { createLogger } from '@chamvi/app';
import type { ILogger } from '@chamvi/app';

export const TOKEN = 'a-static-token-of-length';
export const TOKENS = JSON.stringify([{
    value: TOKEN,
    id: 'ops',
    permissions: '*',
}]);

/** The app env of the specs that store an API URL, whose name a guard would look up for real. */
export const ALLOW_PRIVATE_ENV = { CONNECTIONS_ALLOW_PRIVATE: 'true' };

/** The real guard on a fake lookup: every name is public but the ones of `privateHosts`. `hosts` holds the names asked for. */
export function createLookupGuard(privateHosts: readonly string[] = []): IDestinationGuard & { hosts: string[] } {
    const hosts: string[] = [];
    const guard = createDestinationGuard({
        lookup: async (hostname) => {
            hosts.push(hostname);

            return [{ address: privateHosts.includes(hostname) ? '10.0.0.5' : '93.184.216.34', family: 4 }];
        },
    });

    return { ...guard, hosts };
}

export type LogEntry = {
    level: string;
    msg: string;
    [key: string]: unknown;
};

export type RecordingLogger = ILogger & {
    entries: LogEntry[];
    /** The raw JSON lines, to check that a value never reached the log. */
    lines: string[];
};

/** The app's JSON line logger at `debug`, its lines kept in memory. */
export function createRecordingLogger(clock?: IClock): RecordingLogger {
    const lines: string[] = [];
    const entries: LogEntry[] = [];
    const logger = createLogger({
        level: 'debug',
        clock,
        write: (line) => {
            lines.push(line);
            entries.push(JSON.parse(line) as LogEntry);
        },
    });

    return Object.assign(logger, { entries, lines });
}

/** A loopback port free right now (the OS picks it, then it is released). */
export function freePort(): Promise<number> {
    return new Promise((resolve, reject) => {
        const server = createServer();

        server.once('error', reject);
        server.listen(0, '127.0.0.1', () => {
            const address = server.address();
            const port = typeof address === 'object' && address ? address.port : 0;

            server.close(() => resolve(port));
        });
    });
}
