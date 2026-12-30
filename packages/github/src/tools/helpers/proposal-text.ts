/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

/** The `#` of an issue reference, also as a character reference. */
const HASH = '(?:#|&#0*35;|&#x0*23;|&num;)';

/** `#1`, `owner/repo#1`, `GH-1` or the URL of an issue or pull request; a digit may be a character reference. */
const REFERENCE = `(?:<?https?://\\S+/(?:issues|pull)/|(?:[a-z\\d][\\w.-]*/[\\w.-]+)?${HASH}|GH-)(?:\\d|&#)`;

/** What Markdown, HTML or character references put between a keyword and its reference: no word. */
const GAP = '(?:<(?!https?:)[^<>]*>|&#?\\w+;|[^\\p{L}\\p{N}<&])*';

/** A character reference that can stand for a part of a mention or reference; only a numeric one also counts without its semicolon. */
const CHARACTER_REFERENCE = /&(?!(?:num|amp|lt|gt|quot|apos|nbsp);|#0*35(?!\d)|#x0*23(?![\da-f]))(?:#(?:\d+|x[\da-f]+);?|[a-z][a-z\d]*;)/gi;

/**
 * An `@`, unless it follows an ASCII letter or digit (an email address,
 * `checkout@v4`) that is not the end of a character reference (`&nbsp@login`),
 * or starts a path segment of a URL (`https://www.npmjs.com/package/@scope/name`),
 * which GitHub renders as a link.
 */
const MENTION = /@(?<!(?:^|[^\w&#])\w*[a-z\d]@)(?<!(?:^|[\s(<])https?:\/\/[a-z\d-]+(?:\.[a-z\d-]+)+\/(?:[\w.~%+@/-]{0,300}\/)?@)/gi;

/** A closing keyword before a reference, as a whole word (`&nbspcloses` holds one). */
const CLOSING_KEYWORD = new RegExp(
    `(c|f|r)(lose[sd]?|ix(?:es|ed)?|esolve[sd]?)(?![a-z])(?<!(?:^|[^a-z&])[a-z]+\\1\\2)(?=${GAP}${REFERENCE})`,
    'giu',
);

/**
 * Model text for a proposal's pull request body that notifies nobody,
 * closes no issue and hides nothing in an HTML comment: a
 * zero-width joiner after every `@` that may start a mention, inside every
 * closing keyword before a reference (which still links) and in `<!--`, the
 * convention of `neutralizeTitle()`. One follows a character reference
 * too, since GitHub decodes them before it looks. Code is no exception: the
 * joiner is invisible there, and telling code apart needs a Markdown parser.
 */
export function defuseProposalText(text: string): string {
    return text
        .replace(CHARACTER_REFERENCE, '$&\u200D')
        .replace(MENTION, '$&\u200D')
        .replace(CLOSING_KEYWORD, '$1\u200D$2')
        .replace(/<(?=!--)/g, '$&\u200D');
}
