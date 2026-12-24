/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

/** One address of a host name. */
export type HostAddress = {
    address: string;
    family: number;
};

/** Resolves a host name to its addresses (default `dns.lookup`, every address). */
export type AddressLookup = (hostname: string, signal: AbortSignal) => Promise<HostAddress[]>;

export type DestinationGuardOptions = {
    /** Resolves host names (default `lookupHostAddresses`). */
    lookup?: AddressLookup;
};

/**
 * Why a destination is refused: an address that is not public, a host
 * without an address, an unencrypted transport, a URL that is not http(s), or
 * a redirect chain that is too long or leaves http(s).
 */
export type DestinationRefusal = 'private' | 'unresolved' | 'cleartext' | 'unsupported' | 'redirect';

/**
 * Checks a destination before a connection to it. Connect to the addresses it
 * returns (`pinnedLookup()`): a name resolved again may answer another one
 * (DNS rebinding).
 */
export interface IDestinationGuard {
    /**
     * The addresses of `host` (a name or an IP literal, brackets allowed);
     * DestinationRefusedError when it has none, cannot be resolved, or one of
     * them is not public.
     */
    assertHost(host: string, signal: AbortSignal): Promise<string[]>;
    /** `assertHost` for the URL's host; DestinationRefusedError for a URL that is not http(s). */
    assertUrl(url: string | URL, signal: AbortSignal): Promise<string[]>;
}

export type GuardedFetchOptions = {
    /**
     * The proxy variables requests through the global `fetch` honour; default
     * none, or the process's under NODE_USE_ENV_PROXY, as `fetch` itself. A
     * proxy resolves and connects itself, so nothing is pinned behind one.
     */
    proxyEnv?: NodeJS.ProcessEnv;
    /**
     * Refuses (`cleartext`) a redirect from https to http: a 307 or 308 would
     * send the body again unencrypted. Default false.
     */
    refuseCleartextRedirects?: boolean;
};
