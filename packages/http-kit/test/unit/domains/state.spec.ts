/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { defineQuery } from '@rapiq/core';
import type { IQuery, QueryBuildInput } from '@rapiq/core';
import {
    describe,
    expect,
    expectTypeOf,
    it,
} from 'vitest';
import type { DocListQuery, KvListQuery } from '@chamvi/http-kit';
import { createKitClient } from '../../utils/kit.ts';
import { json } from '../../utils/responses.ts';

describe('the state listings', () => {
    it('send what the routes take', async () => {
        const { client, requests } = createKitClient([json({ data: [] }), json({ data: [] })]);

        await client.state.getKv('a', { pagination: { limit: 10, offset: 20 } });
        await client.state.getDocs('a', 'notes', { filters: { issue: 42, open: true }, pagination: { limit: 5 } });

        const [kv, docs] = requests.map((request) => new URL(request.url, 'http://x').searchParams);

        expect([kv!.get('page[limit]'), kv!.get('page[offset]')]).toEqual(['10', '20']);
        expect([docs!.get('filter[issue]'), docs!.get('filter[open]'), docs!.get('page[limit]')]).toEqual(['42', 'true', '5']);
    });

    it('refuse at compile time a kv query the route answers 400 to', () => {
        expectTypeOf<{ pagination: { limit: number; offset: number } }>().toExtend<KvListQuery>();
        expectTypeOf<{ filters: { key: string } }>().not.toExtend<KvListQuery>();
        expectTypeOf<{ pagination: { limit: number }; filters: { key: string } }>().not.toExtend<KvListQuery>();
        expectTypeOf<{ pagination: { limit: number }; sorts: string[] }>().not.toExtend<KvListQuery>();
        // a wider input or a built query may hold any of them
        expectTypeOf<QueryBuildInput>().not.toExtend<KvListQuery>();
        expectTypeOf<IQuery>().not.toExtend<KvListQuery>();

        // @ts-expect-error the kv listing takes no filter
        const filtered: KvListQuery = { filters: { key: 'k' } };
        // @ts-expect-error nor a sort
        const sorted: KvListQuery = { sorts: ['key'] };

        expect([filtered, sorted]).toHaveLength(2);
    });

    it('refuse at compile time a document query the route answers 400 to', () => {
        expectTypeOf<{
            filters: {
                title: string;
                issue: number;
                open: boolean;
                owner: null
            };
            pagination: { limit: number };
        }>().toExtend<DocListQuery>();
        expectTypeOf<{ filters: { id: string } }>().not.toExtend<DocListQuery>();
        expectTypeOf<{ filters: { 'author.name': string } }>().not.toExtend<DocListQuery>();
        expectTypeOf<{ filters: { issue: number[] } }>().not.toExtend<DocListQuery>();
        expectTypeOf<{ filters: { issue: { $gt: number } } }>().not.toExtend<DocListQuery>();
        expectTypeOf<{ pagination: { limit: number; offset: number } }>().not.toExtend<DocListQuery>();
        expectTypeOf<{ pagination: { limit: number }; sorts: string[] }>().not.toExtend<DocListQuery>();
        expectTypeOf<QueryBuildInput>().not.toExtend<DocListQuery>();
        expectTypeOf<IQuery>().not.toExtend<DocListQuery>();

        // @ts-expect-error a state collection takes no sort
        const sorted: DocListQuery = { sorts: ['issue'] };
        // @ts-expect-error a built query may hold what the route refuses
        const built: DocListQuery = defineQuery({ pagination: { limit: 1 } });

        expect([sorted, built]).toHaveLength(2);
    });
});
