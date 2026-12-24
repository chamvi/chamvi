/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { once } from 'node:events';
import { connect } from 'node:net';
import type { Socket } from 'node:net';
import type { ClockTimer, IClock } from '@chamvi/core';
import { pinnedLookup } from '@chamvi/core';
import { ChamviError, isChamviError } from '@chamvi/errors';
import { createTransport } from 'nodemailer';
import SMTPConnection from 'nodemailer/lib/smtp-connection';
import { isObject } from 'smob';
import { requestError } from '../client/asserts.ts';
import { MAIL_TIMEOUT_MS } from '../client/constants.ts';
import { MAIL_REQUEST_ERROR_CODE } from '../errors/constants.ts';
import type { MailEnvelope, MailSmtpAccount, MailSmtpNormalized } from './types.ts';

const TIMED_OUT = Symbol('timed out');

const CANNOT_CONNECT = 'cannot connect';

const SMTP_UNREACHABLE = 'The SMTP server cannot be reached.';

const HANDED_OVER = 'timed out after the message was handed over; it may have been sent';

/** The nodemailer failures that mean the connection broke or stalled, not that the server refused. */
const CONNECTION_CODES = new Set(['ECONNECTION', 'ESOCKET', 'ETIMEDOUT', 'EDNS']);

/**
 * An open TCP connection to an address the SMTP guard checked, undefined without a guard. nodemailer resolves a
 * name with its own resolver and cache, so only a socket given to it stays on what was checked (no DNS
 * rebinding). Node tries the addresses in turn until one connects, as for IMAP; nothing is sent before, so a
 * fallback never sends twice. `unreachable` is thrown when none connects.
 */
async function openCheckedSocket(smtp: MailSmtpNormalized, signal: AbortSignal, unreachable: () => ChamviError): Promise<Socket | undefined> {
    if (!smtp.destinationGuard) {
        return undefined;
    }

    const addresses = await smtp.destinationGuard.assertHost(smtp.host, signal);

    signal.throwIfAborted();

    const socket = connect({
        host: smtp.host,
        port: smtp.port,
        lookup: pinnedLookup(addresses),
    });

    // nodemailer listens once it has the socket: an error before that must not throw uncaught
    socket.on('error', () => undefined);

    try {
        await once(socket, 'connect', { signal });
    } catch {
        socket.destroy();
        signal.throwIfAborted();

        throw unreachable();
    }

    return socket;
}

/**
 * One transport per call, closed after it; the timeouts are a real-time backstop, the clock race decides.
 * `onHandedOver` is called once the message stream (DATA and its terminator) ended: the transport's logger is
 * the only place nodemailer reports it. The logger reads nothing else, stores nothing and never sees content
 * (`debug` stays off).
 */
function transportOf(account: MailSmtpAccount, socket: Socket | undefined, timeoutMs: number, onHandedOver?: () => void) {
    const { security } = account.smtp;
    const logger = {
        info: (entry: unknown) => {
            if (isObject(entry) && entry.tnx === 'message' && 'outByteCount' in entry) {
                onHandedOver?.();
            }
        },
    };

    return createTransport({
        host: account.smtp.host,
        ...(socket && { connection: socket }),
        port: account.smtp.port,
        secure: security === 'tls',
        requireTLS: security === 'starttls',
        ignoreTLS: security === 'plain',
        auth: { user: account.user, pass: account.password },
        connectionTimeout: timeoutMs,
        greetingTimeout: timeoutMs,
        socketTimeout: timeoutMs,
        logger: onHandedOver ? logger : false,
        debug: false,
        disableFileAccess: true,
        disableUrlAccess: true,
    });
}

/** The fixed reason of a nodemailer failure, never its text (which may quote the server). */
function reasonOf(error: unknown, handedOver: boolean): string {
    const code = (error as { code?: unknown } | undefined)?.code;

    if (typeof code === 'string' && CONNECTION_CODES.has(code)) {
        // after the hand-over a broken connection may have lost only the 250
        return handedOver ? HANDED_OVER : CANNOT_CONNECT;
    }

    switch (code) {
        case 'EAUTH':
            return 'login failed';
        case 'EENVELOPE':
            return 'recipient refused';
        default:
            return 'request failed';
    }
}

/**
 * Sends the raw message to `envelope` over SMTP, raced against `timeoutMs` on the clock and the signal (an
 * abort rethrows its reason). Failures are `requestError('mail_send', account, reason)` with a fixed reason; a
 * timeout, an abort or a broken connection after the message was handed over (before the server's 250) says it
 * may have been sent; a refusal of the SMTP guard is thrown as it is. Resolves with the lower-cased recipients the server refused.
 */
export async function sendSmtp(
    account: MailSmtpAccount,
    raw: Buffer,
    envelope: MailEnvelope,
    timing: { clock: IClock; timeoutMs: number },
    signal?: AbortSignal,
): Promise<Set<string>> {
    signal?.throwIfAborted();

    let handedOver = false;
    const controller = new AbortController();
    let transport: ReturnType<typeof transportOf> | undefined;
    let socket: Socket | undefined;
    let timer: ClockTimer | undefined;
    let onAbort: (() => void) | undefined;
    const interrupted = new Promise<never>((_, reject) => {
        timer = timing.clock.setTimeout(() => reject(TIMED_OUT), timing.timeoutMs);
        timer.unref?.();
        onAbort = () => reject(signal?.reason);
        signal?.addEventListener('abort', onAbort, { once: true });
    });

    interrupted.catch(() => undefined);

    const send = async () => {
        socket = await openCheckedSocket(account.smtp, controller.signal, () => requestError('mail_send', account.id, CANNOT_CONNECT));
        transport = transportOf(account, socket, timing.timeoutMs, () => {
            handedOver = true;
        });

        return transport.sendMail({
            envelope,
            raw,
            signal: controller.signal,
        });
    };
    const sending = send();

    // a send that lost the race settles later, unobserved
    sending.catch(() => undefined);

    try {
        const info = await Promise.race([sending, interrupted]);

        return new Set((info.rejected ?? []).map((address) => String(address).toLowerCase()));
    } catch (error) {
        controller.abort();
        socket?.destroy();

        if (handedOver && (error === TIMED_OUT || signal?.aborted)) {
            throw requestError('mail_send', account.id, HANDED_OVER);
        }

        if (error === TIMED_OUT) {
            throw requestError('mail_send', account.id, 'timed out');
        }

        if (signal?.aborted) {
            throw signal.reason;
        }

        if (isChamviError(error)) {
            throw error;
        }

        throw requestError('mail_send', account.id, reasonOf(error, handedOver));
    } finally {
        timer?.clear();

        if (onAbort) {
            signal?.removeEventListener('abort', onAbort);
        }

        transport?.close();
    }
}

function failure(message: string): ChamviError {
    return new ChamviError({ message, code: MAIL_REQUEST_ERROR_CODE });
}

/**
 * Logs in to the account's SMTP server and quits: nothing is sent. Bounded by `signal`, which closes the
 * transport. The failures are a fixed set of sentences, never the server's text; a refusal of the SMTP guard is
 * thrown as it is.
 */
export async function verifySmtpLogin(account: MailSmtpAccount, signal: AbortSignal): Promise<void> {
    signal.throwIfAborted();

    const { security } = account.smtp;
    let connection: SMTPConnection | undefined;
    let onAbort: (() => void) | undefined;
    let quit = false;

    try {
        const socket = await openCheckedSocket(account.smtp, signal, () => failure(SMTP_UNREACHABLE));
        // its own connection (not a transport's verify()), so an abort closes the socket it opened
        const smtp = new SMTPConnection({
            host: account.smtp.host,
            ...(socket && { connection: socket }),
            port: account.smtp.port,
            secure: security === 'tls',
            requireTLS: security === 'starttls',
            ignoreTLS: security === 'plain',
            connectionTimeout: MAIL_TIMEOUT_MS,
            greetingTimeout: MAIL_TIMEOUT_MS,
            socketTimeout: MAIL_TIMEOUT_MS,
            logger: false,
            debug: false,
        });

        connection = smtp;

        await new Promise<void>((resolve, reject) => {
            onAbort = () => reject(signal.reason);
            signal.addEventListener('abort', onAbort, { once: true });
            // every error (also one after the quit) is handled here
            smtp.on('error', reject);
            smtp.once('end', () => reject(new Error('Connection closed')));
            smtp.connect((error) => {
                if (error) {
                    reject(error);

                    return;
                }

                // a server that offers no AUTH has nothing to log in to (as nodemailer's verify())
                if (!smtp.allowsAuth) {
                    quit = true;
                    smtp.quit();
                    resolve();

                    return;
                }

                smtp.login({ user: account.user, pass: account.password }, (failed) => {
                    if (failed) {
                        reject(failed);

                        return;
                    }

                    quit = true;
                    smtp.quit();
                    resolve();
                });
            });
        });
    } catch (error) {
        signal.throwIfAborted();

        if (isChamviError(error)) {
            throw error;
        }

        throw failure((error as { code?: unknown }).code === 'EAUTH' ?
            'The SMTP server refused the user or password.' :
            SMTP_UNREACHABLE);
    } finally {
        if (onAbort) {
            signal.removeEventListener('abort', onAbort);
        }

        // a failed or aborted login closes the socket now; a quit one closes after the server's answer
        if (!quit) {
            connection?.close();
        }
    }
}
