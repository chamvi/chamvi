/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { ArtifactInput, AttachmentRequestBody } from '../artifact/types.ts';
import type {
    RemoteApproval,
    RunStatusLiteral,
    StartRunBody,
    Usage,
    WaitPoint,
} from '../run/types.ts';

/** A remote run to start at a peer: the target, its input and the caller's lineage. */
export type PeerStartInput = {
    /** The agent at the peer. */
    agent: string;
    /** Its `agent.on()` role. */
    role: string;
    payload: unknown;
    attachments?: ArtifactInput[];
    /** The same key for every resend of one start, so the peer starts one run. */
    idempotencyKey: string;
    peer: {
        /**
         * The local stand-in run, the target of the peer's wake-up ping.
         *
         * @minLength 1
         * @maxLength 255
         */
        standIn: string;
        /** The calling run: the stand-in's parent when it was dispatched, else the stand-in. */
        parent: {
            /**
             * @minLength 1
             * @maxLength 255
             */
            runId: string;
            /** @maxLength 64 */
            agent: string;
            /**
             * The calling run's depth (the stand-in adds no level): the peer's run gets `depth + 1`.
             *
             * @isInt
             * @minimum 0
             * @maximum 8
             */
            depth: number
        };
        /** Whether the caller is tainted; a tainted caller starts a tainted remote run. */
        taint: boolean;
        /**
         * The original person's name, for display only (never a grant).
         *
         * @minLength 1
         * @maxLength 128
         */
        origin?: string;
    };
};

/** A remote run as a peer reports it to the app that started it. */
export type PeerRunView = {
    id: string;
    status: RunStatusLiteral;
    /** The kind of the run's wait point while it waits. */
    waiting?: WaitPoint['kind'];
    /** The approval pending in the run or below it. */
    approval?: Omit<RemoteApproval, 'notifiedAt'>;
    output?: unknown;
    error?: { code: string; message: string };
    tainted: boolean;
    usage: Usage;
};

/** The caller's lineage on a peer start (`peer` of `POST /agents/{name}/runs`). */
export type PeerStartBody = PeerStartInput['peer'];

/** A peer's start: the start body with the receiving `agent.on()` role and the caller's lineage. */
export type PeerStartRunBody = StartRunBody & {
    role: string;
    peer: PeerStartBody;
};

/** The body of `POST /agents/{name}/runs`. */
export type StartRunRequestBody = {
    payload?: unknown;
    /**
     * @minLength 1
     * @maxLength 255
     */
    idempotencyKey?: string;
    /**
     * Where the run came from on the http channel (a caller-defined thread or conversation).
     *
     * @minLength 1
     * @maxLength 255
     */
    address?: string;
    /** @maxItems 16 */
    attachments?: AttachmentRequestBody[];
    /**
     * Peer starts only: the receiving `agent.on()` role. Any other principal sending it gets 400.
     *
     * @maxLength 64
     */
    role?: string;
    /** Peer starts only: the caller's lineage. Any other principal sending it gets 400. */
    peer?: PeerStartBody;
};
