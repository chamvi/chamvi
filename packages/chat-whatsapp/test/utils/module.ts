/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { randomBytes } from 'node:crypto';
import { defineModelAgent } from '@chamvi/core';
import type { ConnectionConfigUpdate, IConnectionHandle } from '@chamvi/core';
import type { IModule } from '@chamvi/app';
import {
    AppToken,
    configModule,
    createLogger,
    engineModule,
    storeModule,
} from '@chamvi/app';
import { buildModuleHarness, createTestConnectionConfigStore } from '@chamvi/app/testing';
import type { ModuleHarnessOptions } from '@chamvi/app/testing';
import { WHATSAPP_CONNECTION_TYPE } from '@chamvi/chat-whatsapp';
import { whatsappModule } from '@chamvi/chat-whatsapp/module';
import type { WhatsAppModuleOptions } from '@chamvi/chat-whatsapp/module';
import { ControllableClock, textModel } from '@chamvi/test-kit';
import {
    ALICE,
    WA_VERSION,
    createFakeSockets,
    createMemoryState,
} from './whatsapp.ts';

export const KEYS = `k1:${randomBytes(32).toString('base64')}`;

export type ModuleWorldInput = Pick<ModuleHarnessOptions, 'check' | 'env' | 'mode'> & {
    patch?: Partial<WhatsAppModuleOptions>;
    /** Saved for the connection `bot` before the module is set up. */
    stored?: ConnectionConfigUpdate;
    /** Further modules of the app. */
    modules?: IModule[];
};

/** An app with one WhatsApp module (`bot`) over fake sockets and the memory store, not set up yet. */
export function createModuleWorld(input: ModuleWorldInput = {}) {
    const clock = new ControllableClock(new Date('2026-11-06T09:00:00Z'));
    const lines: string[] = [];
    const logger = createLogger({
        level: 'debug',
        clock,
        write: (line: string) => {
            lines.push(line);
        },
    });
    const sockets = createFakeSockets();
    const module = whatsappModule({
        connection: 'bot',
        account: 'support',
        policy: { senders: [ALICE] },
        resolveInvoker: (identity) => ({
            id: identity.sender,
            kind: 'whatsapp',
            bindings: [],
        }),
        state: createMemoryState(),
        approvalUrl: (ref) => `https://chamvi.example/ui/approvals?run=${ref.runId}`,
        socketFactory: sockets.factory,
        lookupVersion: async () => WA_VERSION,
        leaseTtlMs: 3000,
        ...input.patch,
    });
    const harness = buildModuleHarness({
        env: input.env ?? { ENCRYPTION_KEYS: KEYS },
        ...(input.mode !== undefined ? { mode: input.mode } : {}),
        ...(input.check !== undefined ? { check: input.check } : {}),
        agents: [defineModelAgent({
            name: 'assistant',
            model: textModel(),
            instructions: 'Answer.',
            channels: [module.on()],
        })],
        modules: [
            configModule({ clock, logger }),
            storeModule(),
            {
                name: 'test:seed',
                dependencies: ['chamvi:store'],
                setup: async (container) => {
                    if (input.stored) {
                        await createTestConnectionConfigStore(container).create('bot', WHATSAPP_CONNECTION_TYPE, input.stored);
                    }
                },
            },
            engineModule(),
            ...(input.modules ?? []),
            module,
        ],
    });

    return {
        clock,
        lines,
        sockets,
        module,
        harness,
        connections: () => harness.container.resolve(AppToken.CONNECTION_SERVICE),
        lockService: () => harness.container.resolve(AppToken.LOCK_SERVICE),
        handle: () => harness.container.resolveAll(AppToken.CONNECTIONS)[0] as IConnectionHandle,
        types: () => harness.container.resolveAll(AppToken.CONNECTION_TYPES).filter(({ definition }) => definition.type === 'whatsapp'),
        /** The connection as its provider lists it. */
        connection: () => harness.container.resolveAll(AppToken.CONNECTION_TYPES).find(({ definition }) => definition.type === 'whatsapp')!.connections()[0]!,
    };
}
