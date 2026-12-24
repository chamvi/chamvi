/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type {
    ConnectionField,
    ConnectionTypeDefinition,
    ConnectionValue,
    ConnectionValues,
} from '@chamvi/core';
import type { ConnectionFieldSource } from '@chamvi/core-kit';
import { WHATSAPP_CONNECTION_TYPE } from '../auth/constants.ts';
import type { WhatsAppPolicy } from '../whatsapp/types.ts';
import type { WhatsAppField } from './types.ts';

/**
 * The WhatsApp connection type: the policy of one session per module. The
 * session itself is paired, so there is no secret, no required field and
 * nothing to test; `open: true` stays a code option.
 */
export function whatsappConnectionDefinition(): ConnectionTypeDefinition {
    return {
        type: WHATSAPP_CONNECTION_TYPE,
        label: 'WhatsApp',
        multiple: false,
        fields: [
            {
                key: 'senders',
                label: 'Senders',
                kind: 'list',
                description: 'Phone number jids (<digits>@s.whatsapp.net) that may start runs, directly and in an allowed group; empty: nobody.',
            },
            {
                key: 'groups',
                label: 'Groups',
                kind: 'list',
                description: 'Group jids (<id>@g.us) whose messages may start runs; empty: no group.',
            },
            {
                key: 'requireGroupMention',
                label: 'Require mention',
                kind: 'boolean',
                description: 'A group message must mention the bot. Default true.',
            },
        ] satisfies (ConnectionField & { key: WhatsAppField })[],
    };
}

/** The channel policy of resolved values, not checked yet; without senders nobody may write. */
export function whatsappPolicyOf(values: ConnectionValues): Extract<WhatsAppPolicy, { senders: readonly string[] }> {
    return {
        senders: (values.senders ?? []) as readonly string[],
        ...(values.groups !== undefined && { groups: values.groups as readonly string[] }),
        ...(values.requireGroupMention !== undefined && { requireGroupMention: values.requireGroupMention as boolean }),
    };
}

/** What a policy given in code fixes: every field, except the senders an open one does not have. */
export function whatsappPresetOf(
    policy: WhatsAppPolicy | undefined,
): Record<string, { value: ConnectionValue; source: ConnectionFieldSource }> {
    if (!policy) {
        return {};
    }

    const source: ConnectionFieldSource = { kind: 'code' };

    return {
        ...('senders' in policy && { senders: { value: [...policy.senders], source } }),
        groups: { value: [...policy.groups ?? []], source },
        requireGroupMention: { value: policy.requireGroupMention ?? true, source },
    };
}
