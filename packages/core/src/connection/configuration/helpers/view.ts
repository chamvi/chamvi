/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { ConnectionSettingsFieldView, ConnectionSettingsView } from '@chamvi/core-kit';
import { connectionFieldSource, isConnectionReloadAwaited } from './declared.ts';
import { requiredConnectionFields, storedConnectionAccount } from '../../resolve.ts';
import type { ConnectionConfigServiceContext, ConnectionListEntry } from '../types.ts';
import { connectionIdentityValues } from './identity.ts';
import { isConnectionResettable } from './repair.ts';
import { isConnectionDeletable, isConnectionEditable } from './target.ts';
import type { ConnectionTarget } from './types.ts';

/** Read from the store on every call: a provider's snapshot is the state of its last load. */
export async function buildConnectionSettingsView(ctx: ConnectionConfigServiceContext, target: ConnectionTarget): Promise<ConnectionSettingsView> {
    const {
        definition,
        declared,
        name,
    } = target;
    const stored = await ctx.configs?.describe(name);
    const loadedGeneration = declared?.loadedGeneration;
    // a delete and create again restarts the revision count: only the row's generation tells them apart
    const recreated = stored !== undefined && loadedGeneration !== undefined && stored.generation !== loadedGeneration;
    const fields: ConnectionSettingsFieldView[] = [];
    const settings: [string, unknown][] = [];

    for (const field of definition.fields) {
        const source = connectionFieldSource(declared, field, stored);

        fields.push({
            key: field.key,
            source,
            ...(field.kind === 'secret' && { set: source.kind !== 'unset' }),
        });

        if (field.kind !== 'secret' && source.kind === 'store') {
            settings.push([field.key, stored?.settings[field.key]]);
        }
    }

    const isSet = (key: string) => fields.some((field) => field.key === key && field.source.kind !== 'unset');
    const hasValue = definition.fields.some((field) => isSet(field.key));
    const missing = requiredConnectionFields(definition, connectionIdentityValues(target, stored?.settings))
        .filter((field) => !isSet(field.key))
        .map((field) => field.label);
    // a pinned connection never loads the store: a leftover row is no pending change
    // a session creates its row after the load: until the first save (revision 0) it holds no configuration to apply
    const bare = declared !== undefined && declared.loadedRevision === undefined && stored?.revision === 0;
    const pending = declared?.editable !== false && !bare && (stored?.revision !== declared?.loadedRevision || recreated);
    const applying = pending && isConnectionReloadAwaited(ctx, target, stored);
    // what the last load refused stays true until a reload or a restart applied a save
    const refused = !pending && declared?.resolved.state === 'incomplete';
    // so does a module that declared itself idle (a policy in code without its credentials)
    const idle = !pending && declared?.resolved.state === 'not_configured';
    // and a stored row the last load could not read (its secrets did not open)
    const unread = declared?.resolved.state === 'failed';
    const failed = !pending && unread;
    let state: ConnectionSettingsView['state'] = 'not_configured';

    if (failed) {
        state = 'failed';
    } else if (hasValue && !idle) {
        state = missing.length === 0 && !refused ? 'configured' : 'incomplete';
    }

    const editable = isConnectionEditable(target, ctx.configs !== undefined);
    // also with a save pending: one of settings only leaves the secrets as unreadable as before
    const resettable = unread && editable && await isConnectionResettable(ctx, name);

    return {
        type: definition.type,
        state,
        ...(state === 'incomplete' && missing.length > 0 && { missing }),
        ...((refused || failed) && declared?.resolved.reason !== undefined && { reason: declared.resolved.reason }),
        ...(resettable && { resettable }),
        settings: Object.fromEntries(settings),
        fields,
        revision: stored?.revision ?? 0,
        ...(stored && { generation: stored.generation }),
        restartRequired: pending && !applying,
        ...(applying && { applying }),
        editable,
        deletable: isConnectionDeletable(target, ctx.configs !== undefined),
    };
}

/** The target as plain data: never the target itself, whose declaration holds secrets. */
export async function buildConnectionListEntry(ctx: ConnectionConfigServiceContext, target: ConnectionTarget): Promise<ConnectionListEntry> {
    const { name, declared } = target;
    const {
        type,
        state,
        missing,
        reason,
        restartRequired,
        applying,
        editable,
        deletable,
    } = await buildConnectionSettingsView(ctx, target);
    const account = declared ? declared.account : storedConnectionAccount(type, name);

    return {
        name,
        type,
        ...(account !== undefined && { account }),
        state,
        ...(missing && { missing }),
        ...(reason !== undefined && { reason }),
        ...((restartRequired || applying) && { pending: true }),
        editable,
        deletable,
    };
}
