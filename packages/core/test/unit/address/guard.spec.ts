/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import {
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import {
    DestinationRefusedError,
    createDestinationGuard,
    lookupHostAddresses,
    resolveHostAddresses,
} from '@chamvi/core';
import type { AddressLookup } from '@chamvi/core';

const PUBLIC = { address: '93.184.216.34', family: 4 };
const { signal } = new AbortController();

const lookup = vi.fn<AddressLookup>();
const guard = createDestinationGuard({ lookup });

beforeEach(() => {
    lookup.mockReset();
    lookup.mockResolvedValue([PUBLIC]);
});

describe('assertHost', () => {
    it('returns the addresses of a public host', async () => {
        await expect(guard.assertHost('example.com', signal)).resolves.toEqual(['93.184.216.34']);
        expect(lookup).toHaveBeenCalledWith('example.com', signal);
    });

    it('returns a public literal without its brackets and without a lookup', async () => {
        await expect(guard.assertHost('[2606:4700::1111]', signal)).resolves.toEqual(['2606:4700::1111']);
        expect(lookup).not.toHaveBeenCalled();
    });

    it.each(['127.0.0.1', '[::1]', '::ffff:127.0.0.1', '169.254.169.254', '10.0.0.5', 'fd00:ec2::254', '0:0:0:0:0:ffff:127.0.0.1%lo0', '::ffff:169.254.169.254%en0', 'fe80::1%eth0'])(
        'refuses the literal %s without a lookup',
        async (host) => {
            await expect(guard.assertHost(host, signal)).rejects.toMatchObject({ code: 'destination_refused', reason: 'private' });
            expect(lookup).not.toHaveBeenCalled();
        },
    );

    it('refuses localhost through the system lookup', async () => {
        await expect(createDestinationGuard().assertHost('localhost', signal)).rejects.toMatchObject({ reason: 'private' });
    });

    it('refuses a host with one private address among public ones', async () => {
        lookup.mockResolvedValue([PUBLIC, { address: '10.0.0.5', family: 4 }]);

        await expect(guard.assertHost('mixed.example', signal)).rejects.toMatchObject({ reason: 'private' });
    });

    it('refuses a host without an address and a failing lookup as unresolved', async () => {
        lookup.mockResolvedValueOnce([]);
        lookup.mockRejectedValueOnce(new Error('ENOTFOUND gone.example'));

        for (let attempt = 0; attempt < 2; attempt++) {
            const error = await guard.assertHost('gone.example', signal).catch((reason: unknown) => reason);

            expect(error).toBeInstanceOf(DestinationRefusedError);
            expect(error).toMatchObject({ reason: 'unresolved', message: 'The destination host cannot be resolved.' });
        }
    });

    it('rethrows the abort reason when the signal aborted during the lookup', async () => {
        const reason = new Error('stopped');

        for (const settle of ['reject', 'resolve'] as const) {
            const controller = new AbortController();

            lookup.mockImplementationOnce(async () => {
                controller.abort(reason);

                if (settle === 'reject') {
                    throw new Error('lookup cancelled');
                }

                return [PUBLIC];
            });

            await expect(guard.assertHost('example.com', controller.signal)).rejects.toBe(reason);
        }
    });
});

describe('assertUrl', () => {
    it('returns the checked addresses of an http(s) URL', async () => {
        await expect(guard.assertUrl('https://example.com:8443/a', signal)).resolves.toEqual(['93.184.216.34']);
        expect(lookup).toHaveBeenCalledWith('example.com', signal);
    });

    it.each(['ftp://example.com/', 'file:///etc/passwd', 'no url'])('refuses %s as unsupported without a lookup', async (url) => {
        await expect(guard.assertUrl(url, signal)).rejects.toMatchObject({ reason: 'unsupported' });
        expect(lookup).not.toHaveBeenCalled();
    });

    it('checks the hostname of a bracketed IPv6 URL', async () => {
        await expect(guard.assertUrl(new URL('https://[::1]:8443/'), signal)).rejects.toMatchObject({ reason: 'private' });
        // the URL parser turns the other spellings of an IPv4 address into the dotted one
        await expect(guard.assertUrl('http://2130706433/', signal)).rejects.toMatchObject({ reason: 'private' });
    });
});

describe('resolveHostAddresses', () => {
    it('hands the lookup\'s own failure and an empty answer to the caller', async () => {
        const failure = new Error('ENOTFOUND');

        lookup.mockRejectedValueOnce(failure);
        await expect(resolveHostAddresses('gone.example', lookup, signal)).rejects.toBe(failure);

        lookup.mockResolvedValueOnce([]);
        await expect(resolveHostAddresses('gone.example', lookup, signal)).resolves.toEqual([]);
    });
});

describe('lookupHostAddresses', () => {
    it('does not look up for an aborted signal', async () => {
        const reason = new Error('stopped');

        await expect(lookupHostAddresses('localhost', AbortSignal.abort(reason))).rejects.toBe(reason);
    });
});

describe('DestinationRefusedError', () => {
    it.each([
        ['private', 'The destination is not a public address.'],
        ['unresolved', 'The destination host cannot be resolved.'],
        ['cleartext', 'A connection saved in the dashboard must use an encrypted transport.'],
        ['unsupported', 'The destination must be an http or https URL.'],
        ['redirect', 'The destination redirected too often or to an unsupported URL.'],
    ] as const)('says a fixed sentence for %s', (reason, message) => {
        expect(new DestinationRefusedError(reason)).toMatchObject({
            code: 'destination_refused',
            reason,
            message,
        });
    });
});
