/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { globSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import tailwindTheme from '@vuecs/theme-tailwind';
import { describe, expect, it } from 'vitest';
import uiKitTheme from '@chamvi/ui-kit-theme';

const PACKAGES = fileURLToPath(new URL('../../../', import.meta.url));

/**
 * The state modifiers: a class that only ever qualifies another one
 * (`.shell.has-accounts`, `.callout.decided.denied`, `tr.clickable`,
 * `.nums .zero`) keeps its bare name, as authup's `.a-picker-item.active`.
 */
export const STATE_CLASSES = new Set([
    'clickable',
    'decided',
    'denied',
    'full',
    'has-accounts',
    'is-invalid',
    'linked',
    'none',
    'off',
    'single',
    'soon',
    'spaced',
    'static',
    'warn',
    'zero',
]);

/** Every class token a string, array or object of a theme holds. */
function themeTokens(value: unknown, into = new Set<string>()): Set<string> {
    if (typeof value === 'string') {
        for (const token of value.split(/\s+/)) {
            if (token) {
                into.add(token);
            }
        }
    } else if (value && typeof value === 'object') {
        for (const entry of Object.values(value)) {
            themeTokens(entry, into);
        }
    }

    return into;
}

/** The utilities `@vuecs/theme-tailwind` emits (`p-8`, `text-center`). */
const UTILITIES = themeTokens(tailwindTheme().elements);

/** A Tailwind utility with an arbitrary value (`leading-[1.15]`). */
const ARBITRARY_UTILITY = /^[a-z]+(-[a-z]+)*-\[[^\]\s]+\]$/;

/** The stem a template literal completes with an interpolation (`` `ch-chip-${tone}` ``). */
const PREFIXED_STEM = /^ch-[\w-]*-$/;

function isAllowed(name: string): boolean {
    return name.startsWith('ch-') ||
        name.startsWith('vc-') ||
        name === 'dark' ||
        STATE_CLASSES.has(name) ||
        UTILITIES.has(name) ||
        ARBITRARY_UTILITY.test(name);
}

function files(pattern: string): string[] {
    return globSync(pattern, { cwd: PACKAGES })
        .filter((path) => !path.includes('node_modules') && !path.includes('/dist/') && !path.endsWith('.d.ts'))
        .sort();
}

function read(path: string): string {
    return readFileSync(`${PACKAGES}${path}`, 'utf8');
}

/** `<class>  <file>` for every class not allowed, once per file. */
function offenders(entries: Iterable<[string, string]>): string[] {
    const found = new Set<string>();

    for (const [name, file] of entries) {
        if (!isAllowed(name)) {
            found.add(`${name}  ${file}`);
        }
    }

    return Array.from(found).sort();
}

const SOURCE_ROOTS = ['ui/app', 'ui-kit/src', '*-ui/app'];
const VUE_FILES = SOURCE_ROOTS.flatMap((root) => files(`${root}/**/*.vue`));
const SCRIPT_FILES = [...VUE_FILES, ...SOURCE_ROOTS.flatMap((root) => files(`${root}/**/*.ts`))];

/** The class selectors of a stylesheet: the dotted names in each rule's prelude, outside at-rules. */
function* cssClasses(file: string): Generator<[string, string]> {
    const css = read(file).replaceAll(/\/\*[\s\S]*?\*\//g, '');

    for (const [, prelude = ''] of css.matchAll(/([^{};]+)\{/g)) {
        if (prelude.trimStart().startsWith('@')) {
            continue;
        }

        for (const [, name = ''] of prelude.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)) {
            yield [name, file];
        }
    }
}

/**
 * Where the expression starting at `start` ends: its unmatched closing
 * bracket, or at depth 0 a `;` or a line end (`statement`), also a `,`
 * (`list`); a function `body` ends only at its closing brace.
 */
function expressionEnd(source: string, start: number, mode: 'statement' | 'list' | 'body' = 'statement'): number {
    let depth = 0;
    let end = start;

    for (; end < source.length; end++) {
        const char = source.charAt(end);

        if (char === '\'' || char === '"' || char === '`') {
            const close = source.indexOf(char, end + 1);

            end = close === -1 ? source.length : close;
        } else if ('([{'.includes(char)) {
            depth += 1;
        } else if (')]}'.includes(char)) {
            if (depth === 0) {
                break;
            }

            depth -= 1;
        } else if (depth === 0 && mode !== 'body' && (char === ';' || char === '\n' || (mode === 'list' && char === ','))) {
            break;
        }
    }

    return end;
}

/**
 * The expressions that compose classes: `:class` and `:theme-class`
 * bindings, the initializer of a binding whose name says class
 * (`const classes = ...`), the body of a function whose name says class
 * (`function rowClass() {}`) and the value of a `class` or `classes`
 * property (`{ key: 'id', class: 'ch-mono' }`).
 */
function classExpressions(source: string): string[] {
    const expressions = Array.from(source.matchAll(/\s(?::|v-bind:)(?:class|theme-class)="([^"]*)"/g), (match) => match[1] ?? '');

    for (const match of source.matchAll(/\b(?:const|let|var)\s+\w*class\w*\s*=/gi)) {
        const start = match.index + match[0].length;

        expressions.push(source.slice(start, expressionEnd(source, start)));
    }

    for (const match of source.matchAll(/\bfunction\s+\w*class\w*\s*\([^)]*\)[^{]*\{/gi)) {
        const start = match.index + match[0].length;

        expressions.push(source.slice(start, expressionEnd(source, start, 'body')));
    }

    for (const match of source.matchAll(/[{,]\s*(?:class|classes)\s*:/g)) {
        const start = match.index + match[0].length;

        expressions.push(source.slice(start, expressionEnd(source, start, 'list')));
    }

    return expressions;
}

/**
 * The class tokens of a template literal's static parts. A part that runs
 * into an interpolation ends in a stem, which must be `ch-...-`; a stem or
 * a suffix around an interpolation that is not comes back with its `${...}`,
 * so it is never allowed.
 */
function templateTokens(literal: string): string[] {
    const parts = literal.slice(1, -1).split(/\$\{(?:[^{}]|\{[^{}]*\})*\}/);
    const found: string[] = [];

    parts.forEach((part, index) => {
        const words = part.split(/\s+/);
        const last = words.length - 1;

        words.forEach((word, position) => {
            if (!word) {
                return;
            }

            if (position === last && index < parts.length - 1) {
                if (!PREFIXED_STEM.test(word)) {
                    found.push(`${word}\${...}`);
                }
            } else if (position === 0 && index > 0) {
                found.push(`\${...}${word}`);
            } else {
                found.push(word);
            }
        });
    });

    return found;
}

/**
 * The classes of a class expression: the tokens of its quoted strings
 * (not the ones it compares against, `kind === 'llm'`) and of its template
 * literals, and every unquoted object key whose value is a condition
 * (`{ off: !ok }`; a key with a string or object value is a slot name).
 */
function expressionClasses(expression: string): string[] {
    const templates = Array.from(expression.matchAll(/`[^`]*`/g), (match) => match[0]);
    const rest = expression
        .replaceAll(/`[^`]*`/g, "''")
        .replaceAll(/[!=]==?\s*(?:'[^']*'|"[^"]*")/g, '')
        .replaceAll(/(?:'[^']*'|"[^"]*")\s*[!=]==?/g, '');
    const quoted = Array.from(rest.matchAll(/'([^']*)'|"([^"]*)"/g), (match) => match[1] ?? match[2] ?? '').flatMap((value) => value.split(/\s+/));
    const keys = Array.from(rest.matchAll(/[{,]\s*([A-Za-z_$][\w$-]*)\s*:\s*(?=[^\s'"`{[])/g), (match) => match[1] ?? '');

    return [...quoted, ...templates.flatMap((literal) => templateTokens(literal)), ...keys].filter(Boolean);
}

/** The classes of a source that are not allowed. */
function composedOffenders(source: string): string[] {
    return classExpressions(source).flatMap((expression) => expressionClasses(expression)).filter((name) => !isAllowed(name));
}

/** The static `class` attributes of a template. */
function* templateClasses(file: string): Generator<[string, string]> {
    for (const [, value = ''] of read(file).matchAll(/\sclass="([^"]*)"/g)) {
        for (const token of value.split(/\s+/)) {
            if (token) {
                yield [token, file];
            }
        }
    }
}

describe('the ch- prefix of the structural classes', () => {
    it('finds the sources it checks', () => {
        expect(files('ui-kit-theme/assets/css/**/*.css').length).toBeGreaterThan(1);
        expect(VUE_FILES.length).toBeGreaterThan(40);
    });

    it('prefixes every class selector of assets/css', () => {
        const css = files('ui-kit-theme/assets/css/**/*.css');

        expect(offenders(css.flatMap((file) => Array.from(cssClasses(file))))).toEqual([]);
    });

    it('prefixes every static class of the ui, ui-kit and page templates', () => {
        expect(offenders(VUE_FILES.flatMap((file) => Array.from(templateClasses(file))))).toEqual([]);
    });

    it('prefixes every class a binding or a script composes', () => {
        const found = SCRIPT_FILES.flatMap((file) => composedOffenders(read(file)).map((name) => `${name}  ${file}`));

        expect(Array.from(new Set(found)).sort()).toEqual([]);
    });

    it('prefixes every class string of the theme', () => {
        expect(offenders(Array.from(themeTokens(uiKitTheme().elements), (name) => [name, 'ui-kit-theme/src/index.ts']))).toEqual([]);
    });

    it('accepts prefixed classes, stems, state modifiers and slot names', () => {
        expect(composedOffenders([
            '<span :class="[\'ch-chip\', `ch-chip-${tone}`, { \'is-invalid\': bad, off: !ok }]" />',
            '<VCPagination :theme-class="{ label: \'ch-field-label\', root: \'vc-pagination\' }" />',
            'const classes = computed(() => [`ch-step ch-step-${kind}`, { \'ch-step-err\': failed }]);',
            'const columns = [{ key: \'id\', class: \'ch-mono\' }, { key: \'go\', classes: { cell: \'ch-go\' } }];',
            'function rowClass(row) { return row.kind === \'llm\' ? \'ch-kind-llm\' : \'\'; }',
            'function cellClass(cell) {\n    if (cell.kind === "id") {\n        return "ch-mono";\n    }\n\n    return \'\';\n}',
        ].join('\n'))).toEqual([]);
    });

    it.each([
        ['a stem without ch-', 'const classes = computed(() => [`field-msg-${severity}`]);'],
        ['an unprefixed stem after a prefixed class', 'const classes = `ch-chip x-${tone}`;'],
        ['an unprefixed class before an interpolation', 'const classes = `card ${tone}`;'],
        ['a static template literal', 'const classes = `card`;'],
        ['an unquoted key of a class object', 'const classes = { err: failed };'],
        ['an unquoted key of a :class object', '<span :class="[\'ch-chip\', { err: failed }]" />'],
        ['a class property of a table', 'const columns = [{ key: \'id\', class: \'mono\' }];'],
        ['a classes property of a table', 'const columns = [{ key: \'id\', classes: { cell: \'mono\' } }];'],
    ])('catches %s', (_, source) => {
        expect(composedOffenders(source)).not.toEqual([]);
    });

    it.each([
        ['a string of a one-line class function', 'function rowClass(row) { return row.ok ? \'card\' : \'\'; }'],
        ['a string of a multiline class function', 'function rowClass(row) {\n    if (row.kind === \'llm\') {\n        return \'ch-kind-llm\';\n    }\n\n    return \'card\';\n}'],
        ['a double-quoted class string', 'const classes = row.kind === "llm" ? "card" : "";'],
    ])('reports the class of %s', (_, source) => {
        expect(composedOffenders(source)).toEqual(['card']);
    });
});
