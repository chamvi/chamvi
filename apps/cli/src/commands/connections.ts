/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import * as nodeModule from 'node:module';
import type { ConnectionRewrap } from '@chamvi/app';
import { defineCommand } from 'citty';
import type { CommandDef } from 'citty';
import { CONNECTIONS_DEFAULT_APP_NOTICE } from '../entry/constants.ts';
import { loadEntryApp, resolveEntry } from '../entry/module.ts';
import { EXIT_CODE } from '../run/constants.ts';
import { assertKnownArgs, createUsageError } from '../run/helpers.ts';
import type { CliContext } from '../run/types.ts';
import { CONNECTION_OPERATION_NAMES, ENTRY_ARG } from './constants.ts';

const CONNECTIONS_ARGS = {
    operation: {
        type: 'positional',
        description: 'rewrap: wrap the data key of every stored connection under the first key of ENCRYPTION_KEYS',
        valueHint: CONNECTION_OPERATION_NAMES.join('|'),
        required: true,
    },
    entry: ENTRY_ARG,
} as const;

/** Names and key ids only, never key material. */
function describeRewrap({
    name, 
    keyId, 
    status, 
}: ConnectionRewrap): string {
    switch (status) {
        case 'active':
            return `${name}: already under the active key ${keyId}`;
        case 'rewrapped':
            return `${name}: rewrapped from key ${keyId}`;
        default:
            return `${name}: its data key does not open with ENCRYPTION_KEYS (stored under key ${keyId}), left unchanged`;
    }
}

/**
 * `chamvi connections rewrap`: wraps the data key of every stored
 * connection under the first key of `ENCRYPTION_KEYS`, so an older key can
 * be removed. Loads the entry without starting the app. Exit codes: 0 every
 * connection is under the active key, 1 one does not open or the database
 * failed, 2 a misuse or a configuration error. No signal handlers: Node's
 * default ends it, and a repeated run does the rest.
 */
export function createConnectionsCommand(context: CliContext): CommandDef<typeof CONNECTIONS_ARGS> {
    return defineCommand({
        meta: {
            name: 'connections',
            description: 'Rewrap the stored connections under the active encryption key',
        },
        args: CONNECTIONS_ARGS,
        async run({ args }) {
            assertKnownArgs(args, CONNECTIONS_ARGS);

            if (!CONNECTION_OPERATION_NAMES.includes(args.operation)) {
                throw createUsageError(`The operation must be ${CONNECTION_OPERATION_NAMES.join(', ')}.`);
            }

            (nodeModule as { setSourceMapsSupport?: (enabled: boolean) => void }).setSourceMapsSupport?.(true);

            const entry = await resolveEntry({
                cwd: context.cwd,
                entry: args.entry,
                kind: 'built',
            });
            const app = await loadEntryApp(entry, context, CONNECTIONS_DEFAULT_APP_NOTICE);

            if (typeof app.rewrapConnections !== 'function') {
                throw createUsageError('The app comes from another @chamvi/app copy without rewrapConnections(); install one @chamvi/app version.');
            }

            let total = 0;
            let unreadable = 0;

            await app.rewrapConnections((result) => {
                const isUnreadable = result.status === 'unreadable';

                total += 1;
                unreadable += isUnreadable ? 1 : 0;
                (isUnreadable ? context.stderr : context.stdout)(`${describeRewrap(result)}\n`);
            }, { env: context.env });

            context.stdout(`${total - unreadable} of ${total} stored connection(s) under the active key\n`);

            if (unreadable > 0) {
                context.setExitCode(EXIT_CODE.FAILURE);
            }
        },
    });
}
