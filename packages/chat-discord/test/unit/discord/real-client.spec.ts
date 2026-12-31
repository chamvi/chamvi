/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

// The lookup of an unknown thread parent on a real discord.js Client: Gateway
// packets go through its own actions and caches, only login and the HTTP
// request of its REST client are stubbed.

import { ChannelType, Client, Events } from 'discord.js';
import type { ClientOptions, ResponseLike } from 'discord.js';
import {
    afterEach,
    describe,
    expect,
    it,
} from 'vitest';
import type { IEngine } from '@chamvi/core';
import type { ChatPayload } from '@chamvi/chat';
import type { DiscordClientFactory } from '../../../src/discord/types.ts';
import {
    ALICE,
    BOT,
    CHANNEL,
    GUILD,
    OTHER_CHANNEL,
    SENTINEL_TOKEN,
    THREAD,
    createDiscordFixture,
    settle,
} from '../../utils/discord.ts';
import type { DiscordFixture } from '../../utils/discord.ts';

/** The internals of a Client a Gateway packet reaches. */
type GatewayClient = {
    user: { id: string } | null;
    guilds: { _add(data: Record<string, unknown>): unknown };
    actions: { MessageCreate: { handle(data: Record<string, unknown>): unknown } };
};

type RealClient = {
    value: DiscordFixture;
    client: Client;
    /** the paths the REST client requested */
    requests: string[];
    /** hands over a MESSAGE_CREATE packet of ALICE in THREAD that mentions the bot */
    deliver(): void;
};

const engines: IEngine[] = [];

afterEach(async () => {
    await Promise.all(engines.map((engine) => engine.stop()));
    engines.length = 0;
});

function threadOf(parent: string): Record<string, unknown> {
    return {
        id: THREAD,
        type: ChannelType.PublicThread,
        guild_id: GUILD,
        parent_id: parent,
        name: 'thread',
    };
}

/**
 * A started channel, its policy limited to CHANNEL, on a real Client that
 * knows the guild with CHANNEL and OTHER_CHANNEL, both of `parentType`, but
 * not the thread. `answer` is Discord's answer to the thread lookup.
 */
async function startReal(
    answer: (client: Client) => Response,
    parentType: ChannelType = ChannelType.GuildText,
): Promise<RealClient> {
    const requests: string[] = [];
    let client: Client | undefined;
    const clientFactory: DiscordClientFactory = (options: ClientOptions) => {
        const made: Client = new Client({
            ...options,
            rest: {
                retries: 0,
                makeRequest: async (url): Promise<ResponseLike> => {
                    requests.push(new URL(url).pathname);

                    // the DOM and undici stream types differ
                    return answer(made) as unknown as ResponseLike;
                },
            },
        });

        made.rest.setToken(SENTINEL_TOKEN);
        made.login = async (token) => token ?? '';
        client = made;

        return made;
    };
    const value = createDiscordFixture({
        patch: {
            clientFactory,
            policy: {
                guilds: [GUILD],
                users: [ALICE],
                channels: [CHANNEL],
            },
        },
    });

    engines.push(value.engine);
    await value.engine.start();

    if (!client) {
        throw new Error('no client was made');
    }

    const gateway = client as unknown as GatewayClient;

    gateway.user = { id: BOT };
    gateway.guilds._add({
        id: GUILD,
        name: 'guild',
        channels: [CHANNEL, OTHER_CHANNEL].map((id) => ({
            id,
            type: parentType,
            name: id,
        })),
    });
    client.emit(Events.ClientReady, client as Client<true>);

    return {
        value,
        client,
        requests,
        deliver: () => {
            gateway.actions.MessageCreate.handle({
                id: '300000000000000001',
                type: 0,
                channel_id: THREAD,
                channel_type: ChannelType.PublicThread,
                guild_id: GUILD,
                content: `<@${BOT}> hello`,
                timestamp: '2026-11-03T10:00:00.000Z',
                edited_timestamp: null,
                author: {
                    id: ALICE,
                    username: 'ada',
                    discriminator: '0',
                    global_name: 'Ada',
                },
                member: { roles: [] },
                mentions: [{
                    id: BOT, 
                    username: 'chamvi', 
                    discriminator: '0', 
                }],
                mention_roles: [],
                attachments: [],
                embeds: [],
            });
        },
    };
}

describe('the lookup of an unknown thread parent on a real Client', () => {
    it('starts the run in the conversation of the looked-up parent the policy allows', async () => {
        const {
            value, 
            requests, 
            deliver, 
        } = await startReal(() => Response.json(threadOf(CHANNEL)));

        deliver();
        await settle();

        const [run, ...others] = await value.runs();

        expect(requests).toEqual([`/api/v10/channels/${THREAD}`]);
        expect(others).toEqual([]);
        expect((run?.trigger.payload as ChatPayload).threadId).toBe(`discord:${GUILD}:${CHANNEL}:${THREAD}`);
        expect(value.errors).toEqual([]);
    });

    it('builds the thread anew when it left the cache meanwhile, under a parent without a thread manager', async () => {
        const {
            value, 
            client, 
            deliver, 
        } = await startReal((current) => {
            current.channels.cache.delete(THREAD);

            return Response.json(threadOf(CHANNEL));
        }, ChannelType.GuildVoice);

        expect(client.channels.cache.get(CHANNEL)).not.toHaveProperty('threads');

        deliver();
        await settle();

        const [run] = await value.runs();

        expect((run?.trigger.payload as ChatPayload | undefined)?.threadId).toBe(`discord:${GUILD}:${CHANNEL}:${THREAD}`);
        expect(value.errors).toEqual([]);
    });

    it('starts nothing for a looked-up parent outside the policy', async () => {
        const {
            value, 
            requests, 
            deliver, 
        } = await startReal(() => Response.json(threadOf(OTHER_CHANNEL)));

        deliver();
        await settle();

        expect(requests).toHaveLength(1);
        expect(await value.runs()).toEqual([]);
    });

    it('starts nothing when the lookup fails', async () => {
        const {
            value, 
            requests, 
            deliver, 
        } = await startReal(() => Response.json({ code: 50001, message: 'Missing Access' }, { status: 403 }));

        deliver();
        await settle();

        expect(requests).toHaveLength(1);
        expect(await value.runs()).toEqual([]);
    });
});
