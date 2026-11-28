/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const CSS = `${ROOT}assets/css/`;

function read(path: string): string {
    return readFileSync(path, 'utf8');
}

function withoutComments(css: string): string {
    return css.replaceAll(/\/\*[\s\S]*?\*\//g, '');
}

/** The statements at the top level of a stylesheet: each up to its `;` or its balanced block. */
function topLevel(css: string): string[] {
    const statements: string[] = [];
    let depth = 0;
    let current = '';

    for (const char of withoutComments(css)) {
        current += char;

        if (char === '{') {
            depth += 1;
        } else if (char === '}') {
            depth -= 1;
        }

        if (depth === 0 && (char === ';' || char === '}')) {
            statements.push(current.trim());
            current = '';
        }
    }

    return statements;
}

const PARTIALS = Array.from(
    read(`${CSS}index.css`).matchAll(/@import\s+"\.\/styles\/([^"]+\.css)"/g),
    (match) => match[1],
);

describe('assets/css/index.css', () => {
    it('declares the cascade layer order before anything else', () => {
        expect(topLevel(read(`${CSS}index.css`))[0]).toBe('@layer theme, vuecs, chamvi, base, components, utilities;');
    });

    it('scans exactly the theme and the vuecs packages', () => {
        const sources = Array.from(withoutComments(read(`${CSS}index.css`)).matchAll(/@source\s+"([^"]+)"/g), (match) => match[1]);

        expect(sources).toEqual([
            '../../src',
            '../../dist',
            '../../node_modules/@vuecs',
            '../../../../node_modules/@vuecs',
            '../../../../@vuecs',
        ]);
    });

    it('imports the CSS of the vuecs component packages into the components layer', () => {
        const imports = topLevel(read(`${CSS}index.css`)).filter((statement) => /^@import "@vuecs\/(?!design"|theme-tailwind")/.test(statement));

        expect(imports.length).toBeGreaterThan(0);

        for (const statement of imports) {
            expect(statement).toMatch(/^@import "@vuecs\/[a-z-]+" layer\(components\);$/);
        }
    });

    it('imports partials that exist', () => {
        expect(PARTIALS.length).toBeGreaterThan(0);

        for (const partial of PARTIALS) {
            expect(existsSync(`${CSS}styles/${partial}`), partial).toBe(true);
        }
    });

    it('wraps every partial but vuecs.css in exactly one layer', () => {
        for (const partial of PARTIALS.filter((name) => name !== 'vuecs.css')) {
            const statements = topLevel(read(`${CSS}styles/${partial}`));

            expect(statements, partial).toHaveLength(1);
            expect(statements[0], partial).toMatch(/^@layer [a-z]+ \{/);
        }
    });

    it('keeps vuecs.css unlayered', () => {
        expect(withoutComments(read(`${CSS}styles/vuecs.css`))).not.toContain('@layer');
    });
});

describe('tsdown.config.ts', () => {
    it('does not bundle or copy the stylesheet', () => {
        const config = withoutComments(read(`${ROOT}tsdown.config.ts`)).replaceAll(/\/\/.*$/gm, '');

        expect(config).not.toMatch(/\bcopy\b/);
        expect(config).not.toMatch(/\.css\b/);
    });
});
