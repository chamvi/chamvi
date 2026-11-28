/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { ConnectionStatus } from '@chamvi/core-kit';
import { describe, expect, it } from 'vitest';
import { translate } from '../../../../utils/translate.ts';
import { STATUS_BADGES } from '../../../../../src/components/entities/connection/constants.ts';
import {
    connectionBadge,
    connectionProblem,
    statusBadge,
} from '../../../../../src/components/entities/connection/helpers.ts';

describe('connectionBadge', () => {
    it('reads the configuration first', () => {
        expect(connectionBadge({
            status: 'disconnected',
            state: 'not_configured',
            live: false,
        }, translate).label).toBe('not configured');
        expect(connectionBadge({ status: 'connected', state: 'incomplete' }, translate).label).toBe('incomplete');
        expect(connectionBadge({
            status: 'disconnected',
            state: 'failed',
            live: false,
        }, translate)).toEqual({ label: 'failed', tone: 'failed' });
    });

    it('does not read a configured connection without a handle as disconnected', () => {
        expect(connectionBadge({
            status: 'disconnected',
            state: 'configured',
            live: false,
        }, translate)).toEqual({ label: 'configured', tone: 'completed' });
    });

    it('keeps the live status of a handle, and of a connection with no configuration', () => {
        expect(connectionBadge({ status: 'failed', state: 'configured' }, translate).label).toBe('failed');
        expect(connectionBadge({ status: 'pairing' }, translate).label).toBe('pairing');
    });
});

describe('connectionProblem', () => {
    it('says what is missing or why, and nothing for a configured one', () => {
        expect(connectionProblem({ state: 'not_configured' }, translate)).toBe('Not configured yet.');
        expect(connectionProblem({ state: 'incomplete', missing: ['Password', 'Host'] }, translate)).toBe('Incomplete: Password, Host missing.');
        expect(connectionProblem({ state: 'incomplete', reason: 'PUBLIC_URL is required.' }, translate)).toBe('Incomplete: PUBLIC_URL is required.');
        expect(connectionProblem({ state: 'failed', reason: 'The stored secrets cannot be read (decryption_failed).' }, translate)).toBe('Failed: The stored secrets cannot be read (decryption_failed).');
        expect(connectionProblem({ state: 'failed' }, translate)).toBe('Failed.');
        expect(connectionProblem({ state: 'configured' }, translate)).toBeUndefined();
        expect(connectionProblem({}, translate)).toBeUndefined();
    });
});

const STATUSES: ConnectionStatus[] = [
    'disconnected',
    'pairing',
    'connecting',
    'connected',
    'logged_out',
    'held_elsewhere',
    'failed',
];

describe('statusBadge', () => {
    it('labels every status in words and gives it a tone', () => {
        for (const status of STATUSES) {
            const badge = statusBadge(status, translate);

            expect(badge.label).not.toContain('_');
            expect(badge.tone).toMatch(/^[a-z]+$/);
        }

        expect(Object.keys(STATUS_BADGES).sort()).toEqual([...STATUSES].sort());
    });

    it('maps the statuses onto the dashboard tones', () => {
        expect(statusBadge('connected', translate)).toEqual({ label: 'connected', tone: 'completed' });
        expect(statusBadge('pairing', translate)).toEqual({ label: 'pairing', tone: 'waiting' });
        expect(statusBadge('connecting', translate)).toEqual({ label: 'connecting', tone: 'running' });
        expect(statusBadge('held_elsewhere', translate)).toEqual({ label: 'held elsewhere', tone: 'waiting' });
        expect(statusBadge('logged_out', translate)).toEqual({ label: 'logged out', tone: 'failed' });
        expect(statusBadge('failed', translate)).toEqual({ label: 'failed', tone: 'failed' });
        expect(statusBadge('disconnected', translate)).toEqual({ label: 'disconnected', tone: 'cancelled' });
    });

    it('shows a status it does not know as is, muted', () => {
        expect(statusBadge('suspended' as ConnectionStatus, translate)).toEqual({ label: 'suspended', tone: 'queued' });
    });
});
