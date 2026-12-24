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
 * without an address, an unencrypted transport, or a redirect chain that is
 * too long or leaves http(s).
 */
export type DestinationRefusal = 'private' | 'unresolved' | 'cleartext' | 'redirect';

/**
 * Checks a destination before a connection to it. The connection resolves
 * the name again, so a host answering differently the second time (DNS
 * rebinding) is not covered; a network policy is the operator's tool for that.
 */
export interface IDestinationGuard {
    /**
     * The addresses of `host` (a name or an IP literal, brackets allowed);
     * DestinationRefusedError when it has none, cannot be resolved, or one of
     * them is not public.
     */
    assertHost(host: string, signal: AbortSignal): Promise<string[]>;
    /** `assertHost` for the URL's host; DestinationRefusedError for a URL that is not http(s). */
    assertUrl(url: string | URL, signal: AbortSignal): Promise<void>;
}
