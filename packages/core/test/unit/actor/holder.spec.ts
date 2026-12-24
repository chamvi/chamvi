/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { describe, expect, it } from 'vitest';
import type { PermissionBinding } from '@chamvi/access';
import { Permission, allPermissions, can } from '@chamvi/access';
import type { Invoker } from '@chamvi/core-kit';
import {
    createHolderActor,
    isActorGranted,
    isActorGrantedSome,
    isSystemActor,
} from '@chamvi/core';
import { ControllableClock } from '../../utils/clock.ts';

function restricted(name: string, query: Record<string, unknown>): PermissionBinding {
    return {
        permission: { name },
        policies: [{ type: 'attributes', query } as never],
    };
}

const NOW = new Date(2026, 10, 11, 10, 0);

const HOLDERS: [string, Invoker, boolean[]][] = [
    ['a principal-shaped', {
        id: 'reader',
        kind: 'token',
        bindings: [{ permission: { name: Permission.AGENT_RUN } }],
    }, [true, true]],
    ['an invoker-shaped', {
        id: 'u1',
        kind: 'oidc',
        name: 'Alice',
        bindings: [restricted(Permission.AGENT_RUN, { name: 'echo', private: false })],
    }, [true, false]],
];

const ATTRIBUTES = [{ name: 'echo', private: false }, { name: 'secret', private: true }];

describe('createHolderActor', () => {
    it.each(HOLDERS)('decides as can() for %s holder', async (_label, holder, expected) => {
        const clock = new ControllableClock(NOW);
        const actor = createHolderActor(holder, clock);

        for (const [i, attributes] of ATTRIBUTES.entries()) {
            const granted = await isActorGranted(actor, Permission.AGENT_RUN, attributes);

            expect(granted).toBe(expected[i]);
            expect(granted).toBe(await can(holder, Permission.AGENT_RUN, { attributes, now: new Date(clock.now()) }));
        }
    });

    it('reads the clock at each check', async () => {
        const clock = new ControllableClock(NOW);
        const actor = createHolderActor({
            bindings: [{
                permission: { name: Permission.AGENT_RUN },
                policies: [{ type: 'date', end: '2027-01-01' } as never],
            }],
        }, clock);

        expect(await isActorGranted(actor, Permission.AGENT_RUN, ATTRIBUTES[0])).toBe(true);

        clock.advance(new Date(2027, 10, 11, 10, 0).getTime() - clock.now());

        expect(await isActorGranted(actor, Permission.AGENT_RUN, ATTRIBUTES[0])).toBe(false);
    });

    it('grants nothing to a holder without bindings', async () => {
        const actor = createHolderActor({ id: 'old', kind: 'token' } as never, new ControllableClock(NOW));

        expect(await isActorGranted(actor, Permission.AGENT_RUN, ATTRIBUTES[0])).toBe(false);
        expect(await isActorGrantedSome(actor, Permission.AGENT_RUN)).toBe(false);
    });

    it('carries no identity and is no system actor', () => {
        const forged: Invoker = {
            id: 'system',
            kind: 'system',
            bindings: allPermissions(),
        };

        for (const holder of [HOLDERS[0]![1], forged]) {
            const actor = createHolderActor(holder, new ControllableClock(NOW));

            expect(actor.identity).toBeUndefined();
            expect(isSystemActor(actor)).toBe(false);
        }
    });
});
