/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { execFile, spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:https';
import type { AddressInfo } from 'node:net';
import { basename, dirname, join } from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export type GitServer = {
    /** `https://localhost:<port>`. */
    origin: string;
    /** The clone URL of the served repository. */
    url: string;
    /** The certificate file git has to trust (`GIT_SSL_CAINFO`). */
    certificate: string;
    /** One entry per request that carried the credential. */
    authorized: string[];
    close: () => Promise<void>;
};

/**
 * The repository at `repository` over HTTPS on localhost (`git http-backend`), readable with the basic
 * credential `<user>:<password>` only; its self-signed certificate is written to `directory`.
 */
export async function createGitServer(options: {
    repository: string; 
    directory: string; 
    credential: string 
}): Promise<GitServer> {
    const key = join(options.directory, 'key.pem');
    const certificate = join(options.directory, 'certificate.pem');

    await execFileAsync('openssl', [
        'req', 
        '-x509', 
        '-newkey', 
        'rsa:2048', 
        '-nodes', 
        '-days', 
        '1',
        '-subj', 
        '/CN=localhost', 
        '-addext', 
        'subjectAltName=DNS:localhost',
        '-keyout', 
        key, 
        '-out', 
        certificate,
    ]);

    const expected = `basic ${Buffer.from(options.credential).toString('base64')}`;
    const authorized: string[] = [];
    const server = createServer({ key: await readFile(key), cert: await readFile(certificate) }, (request, response) => {
        // the scheme is case-insensitive: the SDK sends `basic`, git `Basic`
        if (request.headers.authorization?.replace(/^basic/i, 'basic') !== expected) {
            response.writeHead(401, { 'www-authenticate': 'Basic realm="git"' }).end();

            return;
        }

        const url = new URL(request.url!, 'https://localhost');

        authorized.push(`${request.method} ${url.pathname}`);

        const backend = spawn('git', ['http-backend'], {
            env: {
                PATH: process.env.PATH,
                GIT_PROJECT_ROOT: dirname(options.repository),
                GIT_HTTP_EXPORT_ALL: '1',
                REQUEST_METHOD: request.method,
                PATH_INFO: url.pathname,
                QUERY_STRING: url.search.slice(1),
                CONTENT_TYPE: request.headers['content-type'] ?? '',
                HTTP_CONTENT_ENCODING: request.headers['content-encoding'] ?? '',
                GIT_PROTOCOL: String(request.headers['git-protocol'] ?? ''),
                REMOTE_USER: 'git',
            },
        });
        const chunks: Buffer[] = [];

        request.pipe(backend.stdin);
        backend.stdout.on('data', (chunk: Buffer) => {
            chunks.push(chunk);
        });
        backend.on('close', () => {
            const output = Buffer.concat(chunks);
            const end = output.indexOf('\r\n\r\n');

            for (const line of output.subarray(0, end).toString().split('\r\n')) {
                const [name, value] = line.split(': ');

                if (name === 'Status') {
                    response.statusCode = Number(value!.slice(0, 3));
                } else {
                    response.setHeader(name!, value!);
                }
            }

            response.end(output.subarray(end + 4));
        });
    });

    await new Promise<void>((resolve) => {
        server.listen(0, 'localhost', resolve);
    });

    const origin = `https://localhost:${(server.address() as AddressInfo).port}`;

    return {
        origin,
        url: `${origin}/${basename(options.repository)}/.git`,
        certificate,
        authorized,
        close: () => new Promise<void>((resolve) => {
            server.closeAllConnections();
            server.close(() => resolve());
        }),
    };
}
