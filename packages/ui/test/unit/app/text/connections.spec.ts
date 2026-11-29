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
import { ApiError } from '@chamvi/http-kit';
import type { ConnectionDetailWire, ConnectionWire, IClient } from '@chamvi/http-kit';
import { RouteName } from '../../../../app/router/constants.ts';
import ConnectionView from '../../../../app/views/ConnectionView.vue';
import ConnectionsView from '../../../../app/views/ConnectionsView.vue';
import { fakeClient } from '../../../utils/client.ts';
import { ALL } from '../../../utils/permissions.ts';
import { renderedText } from '../../../utils/text.ts';
import { mountView } from '../../../utils/view.ts';

/*
 * The rendered text of the connections list and a connection's page (the
 * pairing notice), pinned before their strings move into the catalogs: the
 * conversion must leave every line as it is. The status badges and the
 * panel are ui-kit's, pinned there.
 */

const CONNECTIONS: ConnectionWire[] = [
    {
        name: 'mail-work',
        type: 'mail',
        status: 'connected',
        account: 'work',
    },
    {
        name: 'mail-new',
        type: 'mail',
        status: 'disconnected',
        live: false,
        account: 'new',
        state: 'not_configured',
    },
];

const DETAIL: ConnectionDetailWire = {
    name: 'wa',
    type: 'whatsapp',
    status: 'pairing',
    canReset: true,
    widgets: [{ kind: 'qr', value: '2@secret-pairing-material' }],
};

let unmount: (() => void) | undefined;

afterEach(() => {
    unmount?.();
    unmount = undefined;
});

async function openList(api: IClient) {
    const view = await mountView(ConnectionsView, {
        path: '/connections',
        pattern: '/connections',
        name: RouteName.CONNECTIONS,
        client: api,
        names: ALL,
    });

    unmount = view.unmount;

    return view;
}

const listClient = (list: () => Promise<ConnectionWire[]>) => fakeClient({ connection: { getMany: list } });

describe('the rendered text of the connections list', () => {
    it('lists the connections', async () => {
        const { root } = await openList(listClient(async () => CONNECTIONS));

        expect(renderedText(root)).toMatchInlineSnapshot(`
          "operate
          /
          connections
          Connections
          The accounts this app's channels hold, their status and pairing.
          2 connections
          Connection
          Type
          Status
          mail-work
          mail
          connected
          mail-new
          mail
          not configured
          Not configured yet."
        `);
    });

    it('counts a single connection', async () => {
        const { root } = await openList(listClient(async () => [CONNECTIONS[0]!]));

        expect(renderedText(root.querySelector('.ch-live')!)).toMatchInlineSnapshot('"1 connection"');
    });

    it('shows an app without connections', async () => {
        const { root } = await openList(listClient(async () => []));

        expect(renderedText(root)).toMatchInlineSnapshot(`
          "operate
          /
          connections
          Connections
          The accounts this app's channels hold, their status and pairing.
          0 connections
          No connections
          No module of this app exposes a connection you may read (chamvi_connection_read or chamvi_connection_write)."
        `);
    });

    it('shows a load error', async () => {
        const { root } = await openList(listClient(async () => {
            throw new ApiError(500, 'internal_error', 'store offline');
        }));

        expect(renderedText(root)).toMatchInlineSnapshot(`
          "operate
          /
          connections
          Connections
          The accounts this app's channels hold, their status and pairing.
          internal_error · store offline"
        `);
    });
});

describe('the rendered text of a connection page', () => {
    it('points a pairing connection to its page', async () => {
        const view = await mountView(ConnectionView, {
            path: '/connections/wa',
            pattern: '/connections/:name',
            name: RouteName.CONNECTION,
            client: fakeClient({
                connection: {
                    getMany: async () => [DETAIL],
                    getOne: async () => DETAIL,
                    stream: () => new Promise<ReadableStream<Uint8Array>>(() => {}),
                },
            }),
            names: ALL,
        });

        unmount = view.unmount;

        expect(renderedText(view.root.querySelector('.ch-back')!)).toMatchInlineSnapshot('"connections / wa"');
        expect(renderedText(view.testId('connection-pairing')!)).toMatchInlineSnapshot(`
          "This connection waits to be paired. Its QR shows on its page in the sidebar. No page there? Add the dashboard module of its type's
          -ui
          package to the app."
        `);
    });
});
