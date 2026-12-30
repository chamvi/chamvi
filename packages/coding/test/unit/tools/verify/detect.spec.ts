/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { describe, expect, it } from 'vitest';
import { detectVerifyCommands } from '../../../../src/tools/verify/detect.ts';

const manifest = (extra: Record<string, unknown> = {}) => JSON.stringify({
    scripts: {
        build: 'tsdown',
        test: 'vitest',
        dev: 'x',
        lint: 'eslint',
    },
    ...extra,
});
const npmRepo = (extra: Record<string, string> = {}) => ({
    'package.json': manifest(),
    'package-lock.json': '',
    ...extra,
});
const names = (files: Record<string, string>) => detectVerifyCommands(files).map((command) => command.name);

describe('detectVerifyCommands()', () => {
    it('installs npm when it is missing, then the dependencies, then runs the scripts that exist in order', () => {
        expect(detectVerifyCommands(npmRepo())).toEqual([
            { name: 'npm, else mise use -g node@lts', command: 'command -v npm >/dev/null || mise use -g node@lts' },
            { name: 'npm ci', command: 'npm ci' },
            { name: 'npm run lint', command: 'npm run lint' },
            { name: 'npm run test', command: 'npm run test' },
            { name: 'npm run build', command: 'npm run build' },
        ]);
    });

    it('installs the dependencies of a repository without a lockfile too, writing none', () => {
        expect(names({ 'package.json': manifest() })[1]).toBe('npm install --no-package-lock');
        expect(names({ 'package.json': manifest(), 'npm-shrinkwrap.json': '' })[1]).toBe('npm ci');
    });

    it('finds nothing where nothing would be checked', () => {
        expect(names({})).toEqual([]);
        expect(names({ 'package.json': '{' })).toEqual([]);
        expect(names({ 'package.json': 'null' })).toEqual([]);
        // an install alone proves nothing
        expect(names(npmRepo({ 'package.json': manifest({ scripts: { dev: 'x' } }) }))).toEqual([]);
        expect(names({ 'mise.toml': '[tools]\nnode = "26"\n' })).toEqual([]);
        expect(names({ gradlew: '' })).toEqual([]);
    });

    it.each(['pnpm-lock.yaml', 'yarn.lock', 'bun.lock', 'bun.lockb'])('leaves a repository with %s alone: npm would fail it wrongly', (lockfile) => {
        expect(names({ 'package.json': manifest(), [lockfile]: '' })).toEqual([]);
        // its own mise tasks still run, without an npm guard
        expect(names({
            'package.json': manifest(), 
            [lockfile]: '', 
            'mise.toml': '[tasks.test]\nrun = "x"\n', 
        }))
            .toEqual(['mise install', 'mise run test']);
    });

    it.each([
        'mise.toml',
        '.mise.toml',
        '.tool-versions',
        '.nvmrc',
        '.node-version',
        '.python-version',
        '.ruby-version',
        '.go-version',
        '.java-version',
        '.sdkmanrc',
        'rust-toolchain.toml',
        'rust-toolchain',
    ])('installs the versions %s names first', (file) => {
        expect(names(npmRepo({ [file]: 'x\n' })).slice(0, 2)).toEqual(['mise install', 'npm, else mise use -g node@lts']);
    });

    it.each([
        ['26', '26'],
        ['^24.1.0', '24'],
        ['~22', '22'],
        ['20.x', '20'],
        ['v18', '18'],
        ['>=18 <21', '18'],
        ['^20 || ^22', '20'],
        // the floor of an open range is often an end-of-life node
        ['>=26.0.0', 'latest'],
        ['>21', 'latest'],
        ['<21', 'lts'],
        ['*', 'lts'],
        [26, 'lts'],
        [undefined, 'lts'],
        // the version reaches a shell: nothing but a major is copied
        ['26; rm -rf /', 'lts'],
        ['$(id)', 'lts'],
    ])('reads engines.node %s as node@%s', (node, version) => {
        expect(names({ 'package.json': manifest({ engines: { node } }) })[0]).toBe(`npm, else mise use -g node@${version}`);
    });

    it('detects the other ecosystems by their root file', () => {
        expect(names({ 'Cargo.toml': '' })).toEqual(['cargo, else mise use -g rust@latest', 'cargo build', 'cargo test']);
        expect(names({ 'go.mod': '' })).toEqual(['go, else mise use -g go@latest', 'go build ./...', 'go test ./...']);
        expect(names({ 'build.sbt': '' })).toEqual(['java, else mise use -g java@17', 'sbt, else mise use -g sbt@latest', 'sbt -batch test']);
        expect(names({ 'pom.xml': '' })).toEqual(['java, else mise use -g java@17', 'mvn, else mise use -g maven@latest', 'mvn -B verify']);
        expect(names({ 'build.gradle': '' })).toEqual(['java, else mise use -g java@17', 'gradle, else mise use -g gradle@latest', 'gradle build']);
        expect(names({ 'build.gradle.kts': '', gradlew: '' })).toEqual(['java, else mise use -g java@17', 'sh gradlew build']);
    });

    it('checks every ecosystem of a root, installing each tool once', () => {
        expect(names({
            'pom.xml': '', 
            'build.sbt': '', 
            'Cargo.toml': '', 
        })).toEqual([
            'cargo, else mise use -g rust@latest',
            'java, else mise use -g java@17',
            'sbt, else mise use -g sbt@latest',
            'mvn, else mise use -g maven@latest',
            'cargo build',
            'cargo test',
            'sbt -batch test',
            'mvn -B verify',
        ]);
    });

    it.each([
        ['tables', '[tasks.build]\nrun = "b"\n[tasks."test"]\nrun = "t"\n[tasks.release]\nrun = "x"\n', ['test', 'build']],
        ['a commented table', '[tasks.test] # unit tests\nrun = "t"\n', ['test']],
        ['keys', '[tasks]   # checks\nlint = "l"\ntypecheck = { run = "c" }\n', ['lint', 'typecheck']],
        ['dotted keys', 'tasks.test = "t"\n', ['test']],
        ['other tables', '[tasks.deploy]\nrun = "x"\n[env]\ntest = "1"\n# [tasks.test]\n', []],
    ])('reads the mise tasks of %s', (_name, toml, tasks) => {
        for (const file of ['mise.toml', '.mise.toml']) {
            expect(names({ [file]: toml }).slice(1), file).toEqual(tasks.map((task) => `mise run ${task}`));
        }
    });

    it('prefers the mise tasks to the guessed commands and keeps the tool installs', () => {
        expect(names({ 'build.sbt': '', 'mise.toml': '[tasks.test]\nrun = "sbt +test"\n' })).toEqual([
            'mise install',
            'java, else mise use -g java@17',
            'sbt, else mise use -g sbt@latest',
            'mise run test',
        ]);
    });
});
