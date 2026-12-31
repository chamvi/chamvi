/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { canReadConnection, connectionResource } from '@chamvi/core';
import type { ActorContext, IConnectionHandle, IConnectionTypeProvider } from '@chamvi/core';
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
        creatable: ctx.connectionConfigService?.isCreatable(definition.type) ?? false,
        testable: definition.test !== undefined,
        fields: definition.fields.map((field) => ({
            key: field.key,
            label: field.label,
            kind: field.kind,
            ...(field.required !== undefined && { required: field.required }),
            ...(field.requiredWhen !== undefined && { requiredWhen: field.requiredWhen }),
            ...(field.description !== undefined && { description: field.description }),
            ...(field.options !== undefined && { options: field.options }),
            ...(field.multiline !== undefined && { multiline: field.multiline }),
            ...(field.bindsSecrets !== undefined && { bindsSecrets: field.bindsSecrets }),
        })),
    };
}

/**
 * The connections the actor may read: the handles, the declared connections
 * (a handle's status joins its declaration) and the accounts created after
 * the start.
 */
export async function listConnections(ctx: ConnectionHttpServiceContext, actor: ActorContext): Promise<ConnectionView[]> {
    // before the statuses: a reload meanwhile must not leave the replaced one's status beside the new configuration
    const configurations = await ctx.connectionConfigService?.list(actor) ?? [];
    const views = new Map<string, ConnectionView>();

    // a handle needs no configuration, so the service's check does not cover it
    for (const view of ctx.connections().map((handle) => serializeConnection(handle))) {
        if (await canReadConnection(actor, connectionResource(view.name, view.type))) {
            views.set(view.name, view);
        }
    }

    for (const {
        name,
        type,
        ...configuration
    } of configurations) {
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
