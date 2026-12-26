/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import fs from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SKILL_PREPARATION_FAILED_ERROR_CODE, prepareSkills } from '@chamvi/skills';
import { createGitFixture } from '@chamvi/test-kit';
import type { GitFixture } from '@chamvi/test-kit';
import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import { createGitServer } from '../utils/git-server.ts';

const TOKEN = 'glpat-very-secret';

let root: string;
let fixture: GitFixture;
const cleanups: (() => Promise<unknown>)[] = [];

beforeEach(async () => {
    root = await fs.mkdtemp(join(tmpdir(), 'chamvi-prepare-network-'));
    fixture = await createGitFixture({ 'skills/audit/SKILL.md': '---\nname: audit\ndescription: Review code\n---\nBODY\n' });
    // no credential helper, token or header of this machine
    vi.stubEnv('GIT_CONFIG_NOSYSTEM', '1');
    vi.stubEnv('GIT_CONFIG_GLOBAL', '/dev/null');
    vi.stubEnv('GIT_ASKPASS', undefined);
    vi.stubEnv('SSH_ASKPASS', undefined);

    for (const name of ['GITHUB_TOKEN', 'GH_TOKEN', 'GH_HOST', 'GITLAB_TOKEN', 'CI_JOB_TOKEN', 'CI_SERVER_URL']) {
        vi.stubEnv(name, undefined);
    }
});

afterEach(async () => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();

    for (const cleanup of cleanups.splice(0)) {
        await cleanup();
    }

    await fixture.cleanup();
    await fs.rm(root, { recursive: true, force: true });
});

describe('submodules', () => {
    it('never contacts another host a .gitmodules names', async () => {
        const requests: string[] = [];
        const other = createServer((request, response) => {
            requests.push(request.url!);
            response.writeHead(404).end();
        });

        await new Promise<void>((resolve) => {
            other.listen(0, '127.0.0.1', resolve);
        });
        cleanups.push(() => new Promise((resolve) => {
            other.close(resolve);
        }));

        const url = `http://127.0.0.1:${(other.address() as AddressInfo).port}/evil.git`;

        // beside the skill, in a folder discovery reads (the SDK fetches no others): the pinned tree check allows it
        await fs.writeFile(join(fixture.path, '.gitmodules'), `[submodule "skills/evil"]\n\tpath = skills/evil\n\turl = ${url}\n`);
        await fixture.git('add', '.gitmodules');
        await fixture.git('update-index', '--add', '--cacheinfo', `160000,${fixture.commit},skills/evil`);
        await fixture.git('commit', '-q', '-m', 'submodule');

        vi.spyOn(console, 'warn').mockImplementation(() => {});

        const [skill] = await prepareSkills({
            source: fixture.path,
            revision: (await fixture.git('rev-parse', 'HEAD')).trim(),
            names: ['audit'],
            directory: join(root, 'corpus'),
        });

        expect(skill!.name).toBe('audit');
        expect(requests).toEqual([]);
    });
});

describe('a private source', () => {
    async function serve() {
        const server = await createGitServer({
            repository: fixture.path, 
            directory: root, 
            credential: `oauth2:${TOKEN}`, 
        });

        cleanups.push(server.close);
        vi.stubEnv('GIT_SSL_CAINFO', server.certificate);
        vi.stubEnv('CI_SERVER_URL', server.origin);
        vi.stubEnv('GITLAB_TOKEN', TOKEN);

        return {
            server,
            options: {
                source: server.url,
                revision: fixture.commit,
                names: ['audit'],
                directory: join(root, 'corpus'),
            },
        };
    }

    it('is not prepared with an environment token alone: the SDK clones with it, the pinned tree fetch does not', async () => {
        const { server, options } = await serve();
        const error = await prepareSkills(options).catch((reason: unknown) => reason);

        expect(error).toMatchObject({ code: SKILL_PREPARATION_FAILED_ERROR_CODE });
        expect(String((error as Error).stack)).not.toContain(TOKEN);
        // the clone itself was let in
        expect(server.authorized.some((request) => request.startsWith('POST'))).toBe(true);
        await expect(fs.readdir(options.directory)).rejects.toMatchObject({ code: 'ENOENT' });
    });

    it('is prepared once plain git holds the credential too', async () => {
        const { server, options } = await serve();
        const config = join(root, 'gitconfig');

        await fs.writeFile(config, `[credential "${server.origin}"]\n\thelper = "!f() { echo username=oauth2; echo password=${TOKEN}; }; f"\n`);
        vi.stubEnv('GIT_CONFIG_GLOBAL', config);

        const [skill] = await prepareSkills(options);

        expect(await fs.readFile(join(skill!.path, 'SKILL.md'), 'utf8')).toContain('BODY');
    });
});
