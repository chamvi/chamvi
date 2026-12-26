/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type {
    AuthenticationState,
    BaileysEventMap,
    Contact,
    SocketConfig,
    UserFacingSocketConfig,
    WAMessage,
    WAVersion,
} from 'baileys';
import type { ClockTimer, ConversationRef, IClock } from '@chamvi/core';
import type { Invoker } from '@chamvi/core-kit';
import type {
    Adapter,
    Chat,
    Logger,
    Message,
    RawMessage,
    StateAdapter,
} from 'chat';
import type {
    ChatAnswerOptions,
    ChatApprovalRef,
    ChatChannel,
    ChatIngress,
    ChatVoiceOptions,
} from '@chamvi/chat';

/**
 * The persisted WhatsApp session one connector holds while it runs. The
 * provider owns storage, its atomicity and the exclusivity of the location:
 * a second holder must be refused by `acquire`. chamvi calls `saveCreds`
 * and the key store's methods only while the lease is in use (a generation
 * guard refuses later calls), then `flush` once no write is pending, then
 * `release`.
 */
export type WhatsAppAuthLease = {
    /**
     * The loaded creds (Baileys mutates the object in place, `saveCreds`
     * persists it) and the signal key store (`get`, `set`, optional `clear`;
     * Baileys adds its own transaction buffer over these, so a provider's own
     * `transaction` is not called).
     */
    auth: AuthenticationState;
    /** Persists `auth.creds` as it is now; serialized with the key writes. */
    saveCreds(): Promise<void>;
    /** Resolves once every write the lease accepted is durable. */
    flush(): Promise<void>;
    /** Gives the location up for another holder; called after `flush`. */
    release(): Promise<void>;
    /**
     * Optional: resolves when the provider lost the location (e.g. its lease
     * expired and another holder took it); the connection then ends its
     * socket and waits for the location again. Need not settle otherwise.
     */
    lost?: Promise<unknown>;
};

export type WhatsAppAcquireOptions = {
    /**
     * A reset: once the location is held, discard the stored session (creds
     * and keys, also one that cannot be loaded) and hand out an empty one.
     * Nothing is discarded while another holder has it.
     */
    reset?: boolean;
};

/**
 * Hands out the session lease: `createStoreWhatsAppAuth()` (the app's store
 * and keyring), or a caller-supplied provider with the same guarantees.
 */
export interface IWhatsAppAuthProvider {
    /**
     * True when `acquire` honours `reset`. Without it a reset is refused
     * before anything closes: a provider that ignored the option would hand
     * the old session back and the reset would look successful.
     */
    readonly supportsReset?: boolean;
    /**
     * Loads the session and takes the location exclusively; rejects when
     * another holder has it. Should settle soon after `signal` aborts; a
     * lease handed out after the abort is released at once.
     */
    acquire(signal: AbortSignal, options?: WhatsAppAcquireOptions): Promise<WhatsAppAuthLease>;
}

/** Who may start runs: normalized platform ids (jids), never names. */
export type WhatsAppPolicy = {
    /** Phone number jids (`<digits>@s.whatsapp.net`) allowed to write, directly and in an allowed group. */
    senders: readonly string[];
    /** Group jids (`<id>@g.us`) whose messages may start runs; none by default. */
    groups?: readonly string[];
    /** A group message needs to mention the bot; default true. */
    requireGroupMention?: boolean;
} | {
    /** Any resolved sender; `resolveInvoker` still decides who runs (undefined denies). */
    open: true;
    groups?: readonly string[];
    requireGroupMention?: boolean;
};

/** The authenticated identity of one incoming message, as the policy and resolveInvoker see it. */
export type WhatsAppIdentity = {
    /** The operator's account alias. */
    account: string;
    /** The chat: the sender's phone number jid for a direct chat, the group jid for a group. */
    chat: string;
    /** The sender's phone number jid, device suffix removed (a LID only through an authenticated mapping). */
    sender: string;
    group: boolean;
    /** A group message that mentions the bot. */
    mentioned: boolean;
};

/** Pairing material, secret: it reaches onPairing only, never a log or onError. */
export type WhatsAppPairing = {
    /** The QR reference to render for the phone to scan (it rotates). */
    qr: string;
};

/**
 * What the connection is: Baileys' connection events (`pairing` while a QR
 * is outstanding), `held-elsewhere` while another process holds the session
 * (acquire retries), `failed` after an acquire failed (it retries too).
 */
export type WhatsAppConnectionStatus = 'stopped' |
    'connecting' |
    'pairing' |
    'connected' |
    'disconnected' |
    'logged-out' |
    'held-elsewhere' |
    'failed';

/** The members of a Baileys socket chamvi uses (a WASocket is one). */
export type WhatsAppSocket = {
    readonly ev: {
        on<T extends keyof BaileysEventMap>(event: T, listener: (arg: BaileysEventMap[T]) => void): void;
        off<T extends keyof BaileysEventMap>(event: T, listener: (arg: BaileysEventMap[T]) => void): void;
    };
    readonly user?: Contact | undefined;
    readonly signalRepository?: {
        readonly lidMapping: {
            getPNForLID(lid: string): Promise<string | null>;
        };
    };
    end(error: Error | undefined): Promise<void> | void;
    sendMessage(jid: string, content: { text: string }, options?: { messageId?: string }): Promise<WAMessage | undefined>;
    /** Renews an expired media link (a WASocket has it); without it a download is not retried. */
    updateMediaMessage?(message: WAMessage): Promise<WAMessage>;
};

export type WhatsAppMediaDownloadOptions = {
    /** Read at most this many bytes plus one: more is refused by the channel's size check. */
    maxBytes: number;
};

/** Downloads a media message's bytes, bounded; default downloadWhatsAppMedia (Baileys' keys, chamvi's own fetch and decrypt). */
export type WhatsAppMediaDownload = (message: WAMessage, socket: WhatsAppSocket, options: WhatsAppMediaDownloadOptions) => Promise<Uint8Array>;

/** The fetch the download uses (internal; global fetch, tests pass a fake). */
export type WhatsAppMediaFetch = (url: string, init: {
    headers: Record<string, string>;
    /** the download follows redirects itself, checking each target */
    redirect: 'manual';
    signal: AbortSignal;
}) => Promise<Response>;

/** Makes a socket; default Baileys' makeWASocket. */
export type WhatsAppSocketFactory = (config: UserFacingSocketConfig) => WhatsAppSocket;

/**
 * Looks up the WhatsApp Web version a socket announces; undefined uses
 * Baileys' built-in version. Gets an abort signal for the deadline and the
 * connection's close; should stop its request on it.
 */
export type WhatsAppVersionLookup = (signal: AbortSignal) => Promise<WAVersion | undefined>;

export type WhatsAppChatOptions = {
    /** The operator's non-secret alias of the WhatsApp account (the conversation account). */
    account: string;
    /** The session store; see IWhatsAppAuthProvider. */
    auth: IWhatsAppAuthProvider;
    /** Who may start runs; unknown senders are denied. */
    policy: WhatsAppPolicy;
    /** The invoker of an allowed message's runs; undefined denies the message. */
    resolveInvoker: (identity: WhatsAppIdentity) => Invoker | undefined | Promise<Invoker | undefined>;
    /** The Chat SDK state adapter of the Chat. */
    state: StateAdapter;
    /** The approval link (ids only); approvals are answered in the UI, or in a direct chat with `answers`. */
    approvalUrl: (ref: ChatApprovalRef) => string;
    /** Receives pairing material (a QR) while the account is not paired. */
    onPairing: (pairing: WhatsAppPairing) => void;
    /** Each status change (no pairing material); a throw is reported, the change stands. */
    onStatus?: (status: WhatsAppConnectionStatus) => void;
    /** Default `chat`. */
    name?: string;
    /** Default true (runs are tainted). */
    untrusted?: boolean;
    /** Bound of one send; default `CHAT_TIMEOUT_MS`. */
    timeoutMs?: number;
    /**
     * Answers to approvals in a direct chat (see chatChannel's `answers`); off by default.
     * A swipe reply matches the approval message it quotes.
     */
    answers?: ChatAnswerOptions;
    /**
     * Voice notes are transcribed and start runs as text (see chatChannel's `voice`); off by default.
     * A voice note is downloaded only after the policy and `resolveInvoker` allowed it.
     */
    voice?: ChatVoiceOptions;
    /** The connector's clock (reconnect backoff, shutdown bound); default the engine's. */
    clock?: IClock;
    /** Failures nobody awaits; default console.error. Never gets pairing material. */
    onError?: (error: unknown) => void;
    /**
     * The Chat SDK logger; default level `warn`. While a connection runs, Baileys' logger is
     * silent and libsignal's console calls (session keys) are dropped; other console calls pass.
     */
    logger?: Logger;
    /** The Chat's bot user name; default `chamvi`. */
    userName?: string;
    /** Further Baileys socket settings (e.g. `version`, `browser`); auth and logger are chamvi's. */
    socketOptions?: Omit<Partial<SocketConfig>, 'auth' | 'logger'>;
    /** Makes the socket; default Baileys' makeWASocket (tests pass a fake). */
    socketFactory?: WhatsAppSocketFactory;
    /**
     * Looks up the WhatsApp Web version before every socket (each connect and
     * reconnect), bounded by `WHATSAPP_VERSION_LOOKUP_TIMEOUT_MS` and the
     * connection's close; a failure, a timeout or no version falls back to
     * Baileys' built-in version (reported once until a lookup succeeds). Not
     * called when `socketOptions.version` is set. Default Baileys'
     * fetchLatestWaWebVersion (web.whatsapp.com; tests pass a fake).
     */
    lookupVersion?: WhatsAppVersionLookup;
    /** Downloads a voice note's bytes; default chamvi's bounded fetch and decrypt (tests pass a fake). */
    downloadMedia?: WhatsAppMediaDownload;
};

/** The chat of a conversation reference (WhatsAppChatSetup.conversation()). */
export type WhatsAppConversationInput = {
    /** A normalized phone number jid (a direct chat) or group jid. */
    chat: string;
};

export type WhatsAppChatSetup = {
    chat: Chat;
    ingress: ChatIngress;
    channel: ChatChannel;
    status(): WhatsAppConnectionStatus;
    /**
     * Clears the session and pairs again without restarting the channel:
     * ends the socket, flushes and releases the lease, acquires it again with
     * `reset: true` (the provider empties the session under that lease) and
     * saves fresh creds before the new socket (whose QR reaches onPairing).
     * Resolves once the first acquire after the reset settled;
     * InvalidRunStateError while the channel is not started, when the
     * provider has no `supportsReset`, while the status is `held-elsewhere`,
     * or when that acquire finds the session held (nothing is cleared then,
     * and nothing later).
     */
    reset(): Promise<void>;
    /**
     * The reference of a conversation of this channel (e.g. for
     * `cron.on(expr, { conversation, text })`): the identity intake computes
     * for a message in that chat and its address. InvalidAgentDefinitionError
     * for anything but a normalized phone number or group jid.
     */
    conversation(input: WhatsAppConversationInput): ConversationRef;
    /**
     * Replaces the policy for the next message; InvalidAgentDefinitionError
     * (the previous one kept) for a malformed one. Never touches the
     * connection.
     */
    setPolicy(policy: WhatsAppPolicy): void;
};

/** The checked policy (internal). */
export type ResolvedWhatsAppPolicy = {
    /** undefined: open (resolveInvoker decides) */
    senders?: ReadonlySet<string>;
    groups: ReadonlySet<string>;
    requireGroupMention: boolean;
};

/** What the connection needs (internal). */
export type WhatsAppConnectionOptions = {
    auth: IWhatsAppAuthProvider;
    socketFactory: WhatsAppSocketFactory;
    socketOptions?: WhatsAppChatOptions['socketOptions'];
    /** undefined: no lookup, Baileys' built-in version */
    lookupVersion?: WhatsAppVersionLookup;
    onPairing: (pairing: WhatsAppPairing) => void;
    onStatus?: (status: WhatsAppConnectionStatus) => void;
    onError: (error: unknown) => void;
    clock?: IClock;
    /** a batch of messages of the current socket */
    onMessages: (socket: WhatsAppSocket, upsert: BaileysEventMap['messages.upsert']) => void;
};

/** The outcome of one bounded version lookup (internal). */
export type WhatsAppVersionOutcome = {
    /** the looked-up version; undefined: Baileys' built-in one */
    version?: WAVersion;
    /** the lookup threw, named no usable version or missed the deadline (not an abort) */
    failed: boolean;
};

/** One connected session: a lease, its sockets one after the other, then a close (internal). */
export type WhatsAppConnection = {
    status(): WhatsAppConnectionStatus;
    /** the socket of an open connection, else undefined */
    socket(): WhatsAppSocket | undefined;
    connect(ctx: { signal: AbortSignal; clock: IClock }): Promise<void>;
    reset(): Promise<void>;
    close(): Promise<void>;
};

/** What chamvi reads of a message's context info: its mentions and the message it quotes (internal). */
export type WhatsAppContextInfo = {
    mentionedJid?: string[] | null;
    /** the id of the quoted message (a swipe reply) */
    stanzaId?: string | null;
    /** the sender of the quoted message */
    participant?: string | null;
    /** the quoted message's content: present on a quote (a swipe reply), whatever its id */
    quotedMessage?: unknown;
};

/** What the adapter needs (internal). */
export type WhatsAppAdapterOptions = Omit<WhatsAppConnectionOptions, 'onMessages'> & {
    account: string;
    userName: string;
    /** default downloadWhatsAppMedia */
    downloadMedia?: WhatsAppMediaDownload;
    /** the download bound: `voice.maxBytes`, default `CHAT_VOICE_MAX_BYTES` */
    mediaMaxBytes: number;
};

/** The Chat SDK adapter over one WhatsApp connection (internal). */
export type WhatsAppAdapter = Adapter<string, unknown> & {
    readonly connection: WhatsAppConnection;
    /** the authenticated identity of a message this adapter handed over, undefined when unresolved */
    identityOf(message: Message): WhatsAppIdentity | undefined;
    /** the bot's own jid (`botUserId`) on the socket a message arrived through */
    accountOf(message: Message): string | undefined;
    /** one text send, optionally under a caller message id */
    send(threadId: string, text: string, messageId?: string): Promise<RawMessage<unknown>>;
};

/**
 * One acquisition of the lease: every auth callback of its sockets is
 * admitted only while it is in use, so nothing writes under an ended one.
 */
export type WhatsAppGeneration = {
    readonly run: WhatsAppConnectionRun;
    /** aborts with the run's signal, or when this generation closes */
    readonly controller: AbortController;
    readonly signal: AbortSignal;
    /** auth calls are admitted (reads and writes) */
    admitting: boolean;
    /** close began: no socket, no reconnect from here on */
    closed: boolean;
    readonly writes: Set<Promise<unknown>>;
    lease?: WhatsAppAuthLease;
    /** the provider reported the lease lost: nothing is flushed under it */
    leaseLost: boolean;
    /** acquired for a reset: the provider handed out an emptied session */
    reset: boolean;
    /** settles once acquire settled and a late lease was released */
    acquiring?: Promise<void>;
    socket?: WhatsAppSocket;
    detach?: () => void;
    timer?: ClockTimer;
    /** failed reconnect attempts in a row */
    failures: number;
    closing?: Promise<void>;
};

/** One connect until its close: the generations one after the other, and the acquire retries between them. */
export type WhatsAppConnectionRun = {
    readonly clock: IClock;
    readonly signal: AbortSignal;
    closed: boolean;
    generation?: WhatsAppGeneration;
    /** the pending acquire retry */
    retry?: ClockTimer;
    /** acquire retries since the last acquired lease (the backoff step) */
    retries: number;
    /** failed (not held) acquires since the last acquired lease */
    failedAcquires: number;
    /** the held-elsewhere notice went out since the last acquired lease */
    heldReported: boolean;
    /** a failed version lookup was reported since the last one that succeeded */
    versionReported: boolean;
    /** a reset asked for a cleared session: the next acquire asks the provider for it, before any socket */
    clearPending: boolean;
    resetting?: Promise<void>;
    closing?: Promise<void>;
    /** gives back the console guard taken at connect (idempotent) */
    releaseConsole: () => void;
};
