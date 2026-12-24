/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

// @vitest-environment happy-dom

import {
    describe,
    expect,
    it,
} from 'vitest';
import { createApp, defineComponent, h } from 'vue';
import ConnectionPanel from '../../../../../src/components/entities/connection/ConnectionPanel.vue';
import { installTranslator } from '../../../../../src/core/translator/install.ts';
import type {
    ConnectionDetailWire,
    ConnectionWidgetWire,
    ConnectionWire,
    IConnectionAPI,
} from '@chamvi/http-kit';
import { fakeClient } from '../../../../utils/client.ts';
import { flush } from '../../../../utils/timers.ts';

const WIDGETS = [{ kind: 'qr', value: 'pairing-material' }] as ConnectionWidgetWire[];

const DETAIL = {
    name: 'whatsapp',
    type: 'whatsapp',
    status: 'connecting',
    canReset: false,
    widgets: WIDGETS,
} as ConnectionDetailWire;

function fakeApi(detail: ConnectionDetailWire = DETAIL): IConnectionAPI {
    return fakeClient({
        connection: {
            getMany: async () => [],
            getOne: async () => detail,
            reset: async () => DETAIL,
            // the live view is not observed here: the stream never answers
            stream: () => new Promise<ReadableStream<Uint8Array>>(() => {}),
        },
    }).connection;
}

async function mount(
    slots: Record<string, (props: { widgets: ConnectionWidgetWire[] }) => unknown>,
    detail: ConnectionDetailWire = DETAIL,
    listed?: ConnectionWire,
) {
    const root = document.createElement('div');
    const app = createApp(defineComponent(() => () => h(ConnectionPanel, {
        api: fakeApi(detail),
        name: 'whatsapp',
        write: true,
        ...(listed && { listed }),
    }, slots)));

    installTranslator(app);
    app.mount(root);
    await flush();

    return { root, unmount: () => app.unmount() };
}

describe('ConnectionPanel', () => {
    it('hands the widgets to the widgets slot', async () => {
        let seen: ConnectionWidgetWire[] | undefined;
        const { root, unmount } = await mount({
            widgets: (props) => {
                seen = props.widgets;

                return h('p', { 'data-testid': 'custom' }, 'custom widget');
            },
        });

        expect(seen).toEqual(WIDGETS);
        expect(root.querySelector('[data-testid="custom"]')?.textContent).toBe('custom widget');
        unmount();
    });

    it('renders no widget of its own, and never the widget value', async () => {
        const { root, unmount } = await mount({});

        expect(root.querySelector('[data-testid="connection-status"]')).not.toBeNull();
        expect(root.querySelector('.ch-connection-widget')).toBeNull();
        expect(root.innerHTML).not.toContain('pairing-material');
        unmount();
    });

    it('shows the read-only notice when the server sent the reader view despite the allowed name', async () => {
        const reader = {
            name: 'whatsapp',
            type: 'whatsapp',
            status: 'connecting',
        } as ConnectionDetailWire;
        const { root, unmount } = await mount({ widgets: () => h('p', { 'data-testid': 'custom' }) }, reader);

        expect(root.querySelector('[data-testid="connection-readonly"]')).not.toBeNull();
        expect(root.querySelector('[data-testid="custom"]')).toBeNull();
        expect(root.querySelector('[data-testid="connection-reset"]')).toBeNull();
        unmount();
    });

    it('takes the configuration from the listed connection, which the event stream does not carry', async () => {
        const detail = {
            ...DETAIL,
            status: 'connected',
            state: 'not_configured',
        } as ConnectionDetailWire;
        const { root, unmount } = await mount({}, detail, {
            name: 'whatsapp',
            type: 'whatsapp',
            status: 'disconnected',
            state: 'configured',
        });

        expect(root.querySelector('[data-testid="connection-status"]')?.textContent).toContain('connected');
        expect(root.querySelector('[data-testid="connection-status"]')?.textContent).not.toContain('disconnected');
        expect(root.querySelector('[data-testid="connection-state"]')).toBeNull();
        unmount();

        const refused = await mount({}, detail, {
            name: 'whatsapp',
            type: 'whatsapp',
            status: 'connected',
            state: 'incomplete',
            reason: 'policy.senders[0] is refused.',
        });

        expect(refused.root.querySelector('[data-testid="connection-state"]')?.textContent).toContain('policy.senders[0] is refused.');
        refused.unmount();
    });
});
