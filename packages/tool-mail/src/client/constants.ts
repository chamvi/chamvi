/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

/** Milliseconds one mail tool call may take, connecting included. */
export const MAIL_TIMEOUT_MS = 30_000;

/** The default and the largest `limit` of `mail_search` and `mail_thread`. */
export const MAIL_SEARCH_DEFAULT_LIMIT = 20;
export const MAIL_SEARCH_MAX_LIMIT = 50;

/**
 * Matches per folder whose dates a search reads to pick the newest `limit` (uid order is arrival, not date order:
 * imported mail has high uids and old dates). Beyond it the highest uids are the candidates.
 */
export const MAIL_SEARCH_DATE_CANDIDATES = 1000;

/** References of a mail `mail_thread` follows (the last ones, nearest the mail). */
export const MAIL_THREAD_MAX_REFERENCES = 10;

/** Characters of a search result's snippet, and the bytes of the text part read for it. */
export const MAIL_SNIPPET_CHARS = 200;
export const MAIL_SNIPPET_BYTES = 2048;

/** Folder names left out of the default search scope when the server marks no special use. */
export const MAIL_EXCLUDED_FOLDER_NAMES = /trash|junk|spam|papierkorb|gel(ö|oe)scht/i;

/** The message of a mail id whose folder changed UIDVALIDITY or no longer holds the mail. */
export const MAIL_STALE_ID_MESSAGE = 'mail id is stale, search again';

/** The failure of an operation the server answered in part (RFC 9738 MESSAGELIMIT): never a complete result. */
export const MAIL_CAPPED_REASON = 'the server answered for a part of the mails only';

/** The address fields a mail is shown with, read as sent (`addressListOf()`) in the same FETCH as the ENVELOPE. */
export const MAIL_ADDRESS_HEADERS = ['from', 'to', 'cc'];

/** The fetch query of a search result. */
export const MAIL_SUMMARY_QUERY = {
    uid: true,
    envelope: true,
    flags: true,
    internalDate: true,
    bodyStructure: true,
    size: true,
    headers: MAIL_ADDRESS_HEADERS,
} as const;

/** The fetch query that dates a search candidate (`dateOf()`: the Date header, else INTERNALDATE). */
export const MAIL_DATE_QUERY = {
    uid: true,
    envelope: true,
    internalDate: true,
} as const;
