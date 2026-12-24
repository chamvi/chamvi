/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { IConnectionHandle, IConnectionTypeProvider } from '@chamvi/core';
import type { ConnectionTypeView, ConnectionView } from '@chamvi/core-kit';
import type { ConnectionConfigHttpServiceContext, ConnectionHttpServiceContext } from '../types.ts';

export function serializeConnection(handle: IConnectionHandle): ConnectionView {
    return {
        name: handle.name,
        type: handle.type,
        status: handle.status(),
    };
}

export function serializeType(ctx: Pick<ConnectionConfigHttpServiceContext, 'connectionConfigService'>, provider: IConnectionTypeProvider): ConnectionTypeView {
    const { definition } = provider;

    return {
        type: definition.type,
        label: definition.label,
        multiple: definition.multiple,
        creatable: ctx.connectionConfigService.isCreatable(definition.type),
        testable: definition.test !== undefined,
        fields: definition.fields.map((field) => ({
            key: field.key,
            label: field.label,
            kind: field.kind,
            ...(field.required !== undefined && { required: field.required }),
            ...(field.description !== undefined && { description: field.description }),
            ...(field.options !== undefined && { options: field.options }),
            ...(field.multiline !== undefined && { multiline: field.multiline }),
            ...(field.bindsSecrets !== undefined && { bindsSecrets: field.bindsSecrets }),
        })),
    };
}

/**
 * The handles, the declared connections (a handle's status joins its
 * declaration) and the accounts created after the start, unfiltered.
 */
export async function listConnections(ctx: ConnectionHttpServiceContext): Promise<ConnectionView[]> {
    const views = new Map<string, ConnectionView>(ctx.connections().map((handle) => [handle.name, serializeConnection(handle)]));

    for (const {
        name,
        type,
        ...configuration
    } of await ctx.connectionConfigService.list()) {
        views.set(name, {
            ...(views.get(name) ?? {
                name,
                type,
                status: 'disconnected',
                live: false,
            }),
            ...configuration,
        });
    }

    return views.values().toArray();
}
