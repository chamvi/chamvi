/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import net from 'node:net';
import tls from 'node:tls';
import { describe, expect, it } from 'vitest';
import { createMailClient, encodeMailId } from '@chamvi/tool-mail';
import type { MailAttachmentText, MailSearchResult } from '@chamvi/tool-mail';
import { createFakeImap } from '../../utils/imap.ts';
import type { FakeFolder } from '../../utils/imap.ts';
import { accountOf, genericFolders, gmailFolders } from '../../utils/mail.ts';
import { createRecordingGuard, setup } from '../../utils/setup.ts';

/** Every command a read-only client may send; anything else fails the proof. */
const ALLOWED = new Set([
    'CAPABILITY',
    'ID',
    'LOGIN',
    'AUTHENTICATE',
    'LIST',
    'LSUB',
    'NAMESPACE',
    'ENABLE',
    'COMPRESS',
    'EXAMINE',
    'STATUS',
    'SEARCH',
    'UID SEARCH',
    'FETCH',
    'UID FETCH',
    'NOOP',
    'UNSELECT',
    'CLOSE',
    'LOGOUT',
]);

/** Fetch items that set \Seen: RFC822 (not .SIZE or .HEADER), RFC822.TEXT, BODY[...] and BINARY[...]. */
const SEEN_ITEMS = /(^|[\s(])(BODY\[|BINARY\[|RFC822(\.TEXT)?(?=[\s)]|$))/i;

function nameOf(command: string): string {
    const [, first = '', second = ''] = command.split(' ');

    return first.toUpperCase() === 'UID' ? `UID ${second.toUpperCase()}` : first.toUpperCase();
}

function assertReadOnly(commands: string[]) {
    expect(commands.map(nameOf).filter((name) => !ALLOWED.has(name))).toEqual([]);

    const fetches = commands.filter((command) => nameOf(command).endsWith('FETCH'));

    expect(fetches.length).toBeGreaterThan(0);

    for (const fetch of fetches) {
        expect(fetch).not.toMatch(SEEN_ITEMS);
    }

    commands.forEach((command, index) => {
        if (nameOf(command) === 'CLOSE') {
            expect(commands.slice(0, index).some((earlier) => nameOf(earlier) === 'EXAMINE')).toBe(true);
        }
    });
}

function seenFlags(folders: FakeFolder[]): Record<string, boolean> {
    return Object.fromEntries(folders.flatMap((folder) => (folder.messages ?? [])
        .map((message) => [`${folder.path}:${message.uid}`, !!message.seen])));
}

/** Gmail folders whose All Mail uid 7 carries an attachment, so mail_attachment reaches the wire. */
function gmailWithAttachment(): FakeFolder[] {
    const folders = gmailFolders();
    const message = folders.find((folder) => folder.path === '[Gmail]/All Mail')!.messages!.find((entry) => entry.uid === 7)!;

    message.attachments = [{
        filename: 'notes.txt',
        mediaType: 'text/plain',
        content: 'gmail notes',
    }];

    return folders;
}

/** Sends `lines` as tagged commands and resolves once the last one is answered. */
async function talk(port: number, lines: string[]): Promise<void> {
    const socket = net.connect(port, '127.0.0.1');
    const last = new RegExp(`^t${lines.length} `, 'm');

    await new Promise<void>((resolve, reject) => {
        let received = '';

        socket.on('error', reject);
        socket.on('data', (data) => {
            received += data.toString('utf8');

            if (last.test(received)) {
                resolve();
            }
        });
        socket.write(lines.map((line, index) => `t${index + 1} ${line}\r\n`).join(''));
    });

    socket.destroy();
}

describe('read-only on the wire', () => {
    it.each([
        ['a generic server', false, 'INBOX', 2],
        ['gmail', true, '[Gmail]/All Mail', 7],
    ])('sends only read commands to %s and changes no flag', async (_, gmail, folder, uid) => {
        const folders = gmail ? gmailWithAttachment() : genericFolders();
        const before = seenFlags(folders);
        const { call, imap } = await setup(gmail, { fake: { folders } });
        const id = encodeMailId({
            account: 'work',
            folder,
            uidValidity: '42',
            uid,
        });

        await call('mail_accounts');
        await call<MailSearchResult>('mail_search', { account: 'work', query: 'hello' });
        await call<MailSearchResult>('mail_search', { account: 'work', folder });
        await call('mail_get', { id });

        const attachment = await call<MailAttachmentText>('mail_attachment', { id, index: 0 });

        await call('mail_thread', { id });

        expect(attachment.text).toBe(gmail ? 'gmail notes' : 'the attached notes');
        expect(imap.commands.some((command) => /^\S+ UID FETCH \S+ \(.*BODY\.PEEK\[\d+\]/.test(command))).toBe(true);
        assertReadOnly(imap.commands);
        expect(imap.commands.some((command) => nameOf(command) === 'EXAMINE')).toBe(true);
        expect(Object.values(before)).toContain(false);
        expect(seenFlags(folders)).toEqual(before);
    });

    it('rejects every other command and every fetch that sets \\Seen', () => {
        const peek = 'a0 UID FETCH 1 (UID RFC822.SIZE RFC822.HEADER BODY.PEEK[])';

        for (const command of [
            'a1 SELECT INBOX',
            'a1 SETACL INBOX bob lr',
            'a1 XAPPLEPUSHSERVICE aps-version 2',
            'a1 GENURLAUTH "imap://x" INTERNAL',
            'a1 UID STORE 1 +FLAGS (\\Seen)',
            'a1 UID FETCH 1 (UID RFC822)',
            'a1 UID FETCH 1 (UID RFC822.TEXT)',
            'a1 UID FETCH 1 (BINARY[1])',
            'a1 UID FETCH 1 (UID BODY[])',
        ]) {
            expect(() => assertReadOnly([peek, command])).toThrow();
        }

        expect(() => assertReadOnly([peek])).not.toThrow();
    });

    it('runs against a fake that sets \\Seen on a non-peek fetch and on STORE', async () => {
        const folders: FakeFolder[] = [{
            path: 'INBOX',
            messages: [
                { uid: 1, text: 'a' },
                { uid: 2, text: 'b' },
                { uid: 3, text: 'c' },
            ],
        }];
        const imap = await createFakeImap({ folders });

        try {
            await talk(imap.port, [
                'LOGIN bob secret',
                'EXAMINE INBOX',
                'UID FETCH 1 (UID BODY.PEEK[])',
                'UID FETCH 2 (UID RFC822)',
                'UID STORE 3 +FLAGS (\\Seen)',
            ]);
        } finally {
            await imap.close();
        }

        expect(seenFlags(folders)).toEqual({
            'INBOX:1': false,
            'INBOX:2': true,
            'INBOX:3': true,
        });
    });
});

describe('the destination of the read client', () => {
    it('mail_search on an account whose guard refuses its host is a destination_refused tool error and opens no socket', async () => {
        const destinationGuard = createRecordingGuard(['127.0.0.1']);
        const { call, imap } = await setup(false, { account: { destinationGuard } });

        await expect(call('mail_search', { account: 'work' })).rejects.toMatchObject({ code: 'destination_refused', reason: 'private' });
        expect(destinationGuard.hosts).toEqual(['127.0.0.1']);
        expect(imap.commands).toEqual([]);
        expect(imap.closed()).toBe(0);
    });

    it('connects to the address the guard returned, asking once per connection', async () => {
        const destinationGuard = createRecordingGuard();
        const { call } = await setup(false, { account: { host: 'imap.example.test', destinationGuard } });

        await call('mail_accounts');
        await call('mail_search', { account: 'work' });

        expect(destinationGuard.hosts).toEqual(['imap.example.test']);
    });

    it('falls back to the next checked address when the first refuses the connection', async () => {
        // the fake listens on 127.0.0.1 only
        const { call, imap } = await setup(false, {
            account: {
                host: 'imap.example.test',
                destinationGuard: createRecordingGuard([], ['::1', '127.0.0.1']),
            },
        });

        await call('mail_accounts');

        expect(imap.commands.some((command) => nameOf(command) === 'LOGIN')).toBe(true);
    });

    it('presents the name of the account to TLS at the checked address', async () => {
        const names: string[] = [];
        const server = tls.createServer({
            SNICallback: (name, callback) => {
                names.push(name);
                callback(new Error('no certificate'));
            },
        });

        server.on('tlsClientError', () => undefined);
        await new Promise<void>((resolve) => {
            server.listen(0, '127.0.0.1', resolve);
        });

        const { port } = server.address() as net.AddressInfo;
        const client = createMailClient([accountOf(port, 'work', {
            host: 'imap.example.test',
            security: 'tls',
            destinationGuard: createRecordingGuard(),
        })]);

        try {
            await expect(client.accounts()).rejects.toMatchObject({ code: 'mail_request' });
        } finally {
            await client.close();
            server.close();
        }

        expect(names).toEqual(['imap.example.test']);
    });

    it('opens nothing once the call was cancelled during the check', async () => {
        const controller = new AbortController();
        const reason = new Error('stop');
        const { client, imap } = await setup(false, {
            account: {
                destinationGuard: {
                    ...createRecordingGuard(),
                    assertHost: async () => {
                        controller.abort(reason);

                        return ['127.0.0.1'];
                    },
                },
            },
        });

        await expect(client.accounts(controller.signal)).rejects.toBe(reason);
        // a later call is served by a connection of its own
        await new Promise((resolve) => {
            setTimeout(resolve, 50);
        });
        expect(imap.commands).toEqual([]);
    });

    it('an account without destinationGuard connects to 127.0.0.1 as before', async () => {
        const { call, imap } = await setup(false);

        await call('mail_search', { account: 'work' });

        expect(imap.commands.some((command) => nameOf(command) === 'LOGIN')).toBe(true);
    });
});
