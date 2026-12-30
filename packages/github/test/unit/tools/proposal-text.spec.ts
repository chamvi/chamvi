/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { describe, expect, it } from 'vitest';
import { defuseProposalText } from '../../../src/tools/helpers/index.ts';

/** The text with every joiner shown as `|`. */
const shown = (text: string) => defuseProposalText(text).replaceAll('\u200D', '|');

describe('defuseProposalText', () => {
    it.each([
        ['@octocat', '@|octocat'],
        ['cc @org/team.', 'cc @|org/team.'],
        ['(@octocat), **@octocat**, _@octocat_', '(@|octocat), **@|octocat**, _@|octocat_'],
        ['`@octocat`', '`@|octocat`'],
        ['```\n@octocat\n```', '```\n@|octocat\n```'],
        ['&#64;octocat', '&#64;|octocat'],
        ['&#0064;octocat', '&#0064;|octocat'],
        ['&#64octocat', '&#64|octocat'],
        ['&#x40;octocat', '&#x40;|octocat'],
        ['&#X0040;octocat', '&#X0040;|octocat'],
        ['&commat;octocat', '&commat;|octocat'],
        ['&CommAt;octocat', '&CommAt;|octocat'],
        ['&nbsp@octocat', '&nbsp@|octocat'],
        ['&#32@octocat', '&#32|@|octocat'],
        ['@&#111;ctocat', '@|&#111;|ctocat'],
        ['http://x/@octocat', 'http://x/@|octocat'],
        ['xhttps://example.com/@octocat', 'xhttps://example.com/@|octocat'],
        ['[x](https://example.com/)@octocat', '[x](https://example.com/)@|octocat'],
        ['[x](https://example.com/a)(@octocat)', '[x](https://example.com/a)(@|octocat)'],
        ['https://example.com/ /@octocat', 'https://example.com/ /@|octocat'],
    ])('defuses the mention in %j', (text, expected) => {
        expect(shown(text)).toBe(expected);
    });

    it.each([
        'Closes #1',
        'closes: #1',
        'CLOSE #1',
        'closed #1',
        'fix #1',
        'fixes octo/repo#1',
        'Fixed GH-1',
        'resolve gh-1',
        'Resolves https://github.com/octo/repo/issues/1',
        'Resolves https://github.com/octo/repo/issues/1#issuecomment-2',
        'resolved <https://github.com/octo/repo/pull/1>',
        '**Closes** #1',
        '**Closes:** _#1_',
        '_closes #1_',
        'Closes [#1](https://github.com/octo/repo/issues/1)',
        'Closes\n#1',
        'Closes &#35;1',
        'Closes &#x23;1',
        'Closes &num;1',
        'Closes octo/repo&#035;1',
        'Closes&nbsp;#1',
        '&nbspcloses #1',
        'Closes<br>#1',
        'Closes <!-- x --> #1',
        'Closes ##1',
        '`Closes #1`',
    ])('breaks the closing keyword in %j and keeps the reference', (text) => {
        const output = defuseProposalText(text);

        expect(output).toMatch(/(?:c\u200Dlose|f\u200Dix|r\u200Desolve)/i);
        expect(output).not.toMatch(/close|fix|resolve/i);
        expect(output).toMatch(/(?:#|&#35;|&#035;|&#x23;|&num;|GH-|issues\/|pull\/)1/i);
        expect(output.replaceAll('\u200D', '')).toBe(text);
    });

    it('breaks a keyword or a reference written with character references', () => {
        expect(shown('Clo&#115;es #1')).toBe('Clo&#115;|es #1');
        expect(shown('Closes octo&#47;repo#1')).toBe('Closes octo&#47;|repo#1');
        expect(shown('Closes octo&sol;repo#1')).toBe('Closes octo&sol;|repo#1');
    });

    it.each([
        'This fixes the wrong default.',
        'This fixes the wrong default, see #12 and octo/repo#3.',
        'Fixes 3 typos.',
        'The prefix #1 and the fixture #2 stay.',
        'Write to jane.doe+ci@example.com or <mailto:ops@example.com>.',
        'Uses actions/checkout@v4.',
        'https://www.npmjs.com/package/@chamvi/core',
        '[core](https://www.npmjs.com/package/@chamvi/core) and <https://unpkg.com/@scope/pkg@1.0.0/x.js>',
        '[release](https://example.com/fixes#2026) and https://example.com/closes/#1',
        '[profile](https://example.com/?user=@octocat)',
        '[package](https://registry.example.com:8443/@scope/pkg)',
        '[profile](https://example.com/?a=1&amp;user=@octocat)',
        '[guide](https://example.com/a_(b)/@scope/pkg)',
        'https://example.com/?a=1&amp;b=2, a &lt; b, `a &amp;&amp; b`',
        'See [the guide](https://example.com/?a=1&b=2#3), R&D and `npm run lint -- --fix`.',
        '- **Bold**, _italic_ and `code`\n\n> quoted\n\n```yaml\nenabled: true\n```',
    ])('leaves %j as it is', (text) => {
        expect(defuseProposalText(text)).toBe(text);
    });

    it('opens no comment', () => {
        expect(shown('a <!-- chamvi:proposal=x -->')).toBe('a <|!-- chamvi:proposal=x -->');
    });

    it('stays fast on long hostile text', () => {
        const start = performance.now();

        for (const part of ['a', 'fix', 'fixes ', '<', '&', '@', '_', '-', '&#', 'a@', 'fixes <!--', 'fixes -', '[', 'fixes o/', '/@', 'https://a.b/@', 'https://a.b/(', ' https://a.b/((@']) {
            defuseProposalText(part.repeat(100_000));
            defuseProposalText(`fixes ${part.repeat(100_000)}`);
        }

        expect(performance.now() - start).toBeLessThan(5_000);
    });
});
