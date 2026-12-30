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

/** A character of a URL's path, query or fragment; not one that could end the link. */
const URL_CHARACTER = '(?:[\\w.%+@/?=:;,#-]|~(?!~)|&(?:amp;|(?!#?\\w+;)))';

/**
 * A URL with a path, as GitHub links it: nothing in it acts, and a joiner
 * would change where it goes. Balanced parentheses belong to it.
 */
const URL_SPAN = `(?<=^|[\\s(<])https?://[a-z\\d-]+(?:\\.[a-z\\d-]+)+(?::\\d+)?/(?:${URL_CHARACTER}|\\(${URL_CHARACTER}*\\))*`;

/** A character reference that can stand for a part of a mention or reference; only a numeric one also counts without its semicolon. */
const CHARACTER_REFERENCE = '(&(?!(?:num|amp|lt|gt|quot|apos|nbsp);|#0*35(?!\\d)|#x0*23(?![\\da-f]))(?:#(?:\\d+|x[\\da-f]+);?|[a-z][a-z\\d]*;))';

/**
 * An `@`, unless it follows an ASCII letter or digit (an email address,
 * `checkout@v4`) that is not the end of a character reference (`&nbsp@login`).
 */
const MENTION = '(@)(?<!(?:^|[^\\w&#])\\w*[a-z\\d]@)';

/** A closing keyword before a reference, as a whole word (`&nbspcloses` holds one). */
const CLOSING_KEYWORD = `(c|f|r)(lose[sd]?|ix(?:es|ed)?|esolve[sd]?)(?![a-z])(?<!(?:^|[^a-z&])[a-z]+\\1\\2)(?=${GAP}${REFERENCE})`;

/** What gets a joiner after its first group; a URL matches first, without a group, and stays. */
const ACTING = [CHARACTER_REFERENCE, MENTION, CLOSING_KEYWORD].map((pattern) => new RegExp(`${URL_SPAN}|${pattern}`, 'giu'));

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
    let output = text;

    for (const pattern of ACTING) {
        output = output.replace(pattern, (match: string, head?: string) => (
            head === undefined ? match : `${head}\u200D${match.slice(head.length)}`
        ));
    }

    return output.replace(/<(?=!--)/g, '$&\u200D');
}
