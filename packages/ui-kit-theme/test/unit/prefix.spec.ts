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

/** A template literal that builds an unprefixed class (`` `chip-${tone}` ``). */
const UNPREFIXED_TEMPLATE = /`(?!ch-)[a-z]+-\$\{/;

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

/** The quoted strings of an expression, without the ones it compares against (`kind === 'llm'`). */
function literals(expression: string): string[] {
    const uncompared = expression
        .replaceAll(/[!=]==?\s*'[^']*'/g, '')
        .replaceAll(/'[^']*'\s*[!=]==?/g, '');

    return Array.from(uncompared.matchAll(/'([^']*)'/g), (match) => match[1] ?? '');
}

function* tokens(value: string, file: string): Generator<[string, string]> {
    for (const token of value.split(/\s+/)) {
        if (token) {
            yield [token, file];
        }
    }
}

/** The classes of a template: static `class`, the strings and keys of `:class`, the strings of `:theme-class`. */
function* templateClasses(file: string): Generator<[string, string]> {
    const source = read(file);

    for (const [, value = ''] of source.matchAll(/\sclass="([^"]*)"/g)) {
        yield* tokens(value, file);
    }

    for (const [, attribute, expression = ''] of source.matchAll(/\s(?::|v-bind:)(class|theme-class)="([^"]*)"/g)) {
        for (const literal of literals(expression)) {
            yield* tokens(literal, file);
        }

        if (attribute === 'class') {
            for (const [, key = ''] of expression.matchAll(/[{,]\s*([A-Za-z_][\w-]*)\s*:/g)) {
                yield [key, file];
            }
        }
    }
}

/**
 * The expressions that compose classes: `:class` bindings and the
 * initializer of a constant whose name says class (`const classes = ...`).
 */
function classExpressions(source: string): string[] {
    const expressions = Array.from(source.matchAll(/\s(?::|v-bind:)(?:class|theme-class)="([^"]*)"/g), (match) => match[1] ?? '');

    for (const match of source.matchAll(/\bconst\s+\w*class\w*\s*=/gi)) {
        let depth = 0;
        let end = match.index + match[0].length;

        for (; end < source.length; end++) {
            const char = source.charAt(end);

            if ('([{'.includes(char)) {
                depth += 1;
            } else if (')]}'.includes(char)) {
                depth -= 1;
            } else if (depth === 0 && (char === ';' || char === '\n')) {
                break;
            }
        }

        expressions.push(source.slice(match.index, end));
    }

    return expressions;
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

    it('prefixes every class of the ui, ui-kit and page templates', () => {
        expect(offenders(VUE_FILES.flatMap((file) => Array.from(templateClasses(file))))).toEqual([]);
    });

    it('prefixes every class a script composes', () => {
        const entries = SCRIPT_FILES.flatMap((file) => classExpressions(read(file))
            .flatMap((expression) => literals(expression))
            .flatMap((literal) => Array.from(tokens(literal, file))));

        expect(offenders(entries)).toEqual([]);
    });

    it('prefixes every class string of the theme', () => {
        expect(offenders(Array.from(themeTokens(uiKitTheme().elements), (name) => [name, 'ui-kit-theme/src/index.ts']))).toEqual([]);
    });

    it('builds no unprefixed class in a template literal', () => {
        const found = SCRIPT_FILES.flatMap((file) => classExpressions(read(file))
            .flatMap((expression) => Array.from(expression.matchAll(/`[^`]*`/g), (match) => match[0]))
            .filter((literal) => UNPREFIXED_TEMPLATE.test(literal))
            .map((literal) => `${literal}  ${file}`));

        expect(found).toEqual([]);
    });
});
