/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

// @vitest-environment happy-dom

import {
    afterEach,
    describe,
    expect,
    it,
} from 'vitest';
import { createApp, h, nextTick } from 'vue';
import type { App } from 'vue';
import type { ConnectionTypeWire, ConnectionWire } from '@chamvi/http-kit';
import AccountsColumn from '../../../../src/components/utility/AccountsColumn.vue';
import { installTranslator } from '../../../../src/core/translator/install.ts';
import { flush } from '../../../utils/timers.ts';

const TYPE: ConnectionTypeWire = {
    type: 'mail',
    label: 'Mail',
    multiple: true,
    creatable: true,
    testable: false,
    fields: [],
};

const CONNECTIONS: ConnectionWire[] = [
    {
        name: 'mail-work',
        type: 'mail',
        status: 'connected',
        account: 'work',
    },
    {
        name: 'mail-support',
        type: 'mail',
        status: 'failed',
        account: 'support',
    },
    {
        name: 'wa',
        type: 'whatsapp',
        status: 'pairing',
    },
    {
        name: 'mail-new',
        type: 'mail',
        status: 'disconnected',
        live: false,
        account: 'new',
        state: 'not_configured',
    },
    {
        name: 'mail-half',
        type: 'mail',
        status: 'disconnected',
        live: false,
        account: 'half',
        state: 'incomplete',
        missing: ['Password'],
    },
    {
        name: 'mail-idle',
        type: 'mail',
        status: 'disconnected',
        live: false,
        account: 'idle',
        state: 'configured',
    },
];

let mounted: App | undefined;

afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    document.body.innerHTML = '';
});

async function render(props: {
    type?: ConnectionTypeWire;
    canCreate?: boolean;
    current?: string
}): Promise<string> {
    const app = createApp({
        render: () => h(AccountsColumn, {
            type: props.type ?? TYPE,
            connections: CONNECTIONS,
            canCreate: props.canCreate ?? true,
            current: props.current,
        }),
    });

    installTranslator(app);
    document.body.innerHTML = '<div id="app"></div>';
    app.mount('#app');
    mounted = app;
    await flush();
    await nextTick();

    return document.body.innerHTML;
}

describe('AccountsColumn', () => {
    it('lists the accounts of its type with a status dot', async () => {
        const html = await render({});

        expect(html).toContain('work');
        expect(html).toContain('support');
        expect(html).not.toContain('wa<');
        expect(html).toContain('dot-completed');
        expect(html).toContain('dot-failed');
    });

    it('shows a not configured and an incomplete account, and says why', async () => {
        const html = await render({});

        expect(html).toMatch(/data-account="mail-new"[\s\S]*not configured/u);
        expect(html).toMatch(/data-account="mail-half"[^>]*title="Incomplete: Password missing\."/u);
        expect(html).toContain('>incomplete<');
    });

    it('does not read a configured account without a live handle as a failure', async () => {
        const html = await render({});
        const idle = /data-account="mail-idle"[\s\S]*?<\/button>/u.exec(html)?.[0] ?? '';

        expect(idle).toContain('dot-completed');
        expect(idle).not.toContain('disconnected');
    });

    it('marks the current account', async () => {
        const html = await render({ current: 'mail-support' });

        expect(html).toMatch(/data-account="mail-support"[^>]*aria-current="page"/u);
    });

    it('shows Add for a multi-instance type to a session that may create connections', async () => {
        expect(await render({})).toContain('+ Add account');
    });

    it('hides Add for a single-instance type', async () => {
        expect(await render({
            type: {
                ...TYPE,
                multiple: false,
                creatable: false,
            },
        })).not.toContain('+ Add account');
    });

    it('hides Add from a session that may not create connections', async () => {
        expect(await render({ canCreate: false })).not.toContain('+ Add account');
    });

    it('hides Add when the app cannot create accounts of the type', async () => {
        expect(await render({ type: { ...TYPE, creatable: false } })).not.toContain('+ Add account');
    });
});
