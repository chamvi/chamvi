/*
 * The OpenAPI document of the REST API, generated from the controllers by
 * `trapi generate` (the last build step) into `dist/swagger.json`.
 *
 * Nothing rewrites the document afterwards. `@routup/decorators/preset`
 * reads `@DStatus`, `@DProduces` and `@DReturns`; chamvi's `@DQuerySchema`
 * handler contributes the query parameters of the three list routes and
 * the stream's resume parameters, the error response is declared
 * document-wide, and the `ErrorResponse` component rides `data.extra`.
 * `test/unit/openapi/document.spec.ts` checks the result.
 */

import { readFileSync } from 'node:fs';
import {
    RUN_LIST_FILTER_FIELDS,
    RUN_LIST_SORT_FIELDS,
    RUN_LIST_WAIT_KINDS,
    RunStatus,
} from '@chamvi/core-kit';
import type { RunListFilterField } from '@chamvi/core-kit';
import type {
    Parameter,
    RefObjectType,
    Response,
    Type,
} from '@trapi/core';
import { defineConfig } from '@trapi/cli';
import {
    NumericKind,
    method,
    parameterJsDoc,
    readString,
    requireArgument,
} from '@trapi/core';
import { DEFAULT_PAGE_LIMIT, MAX_PAGE_LIMIT } from './src/app/constants.ts';

const PACKAGE = JSON.parse(readFileSync(new URL('package.json', import.meta.url), 'utf8')) as { version: string };

const ERROR_SCHEMA_NAME = 'ErrorResponse';
const ERROR_ISSUE_SCHEMA_NAME = 'ErrorIssue';

const STRING: Type = { typeName: 'string' };
const INTEGER: Type = { typeName: 'integer' };

function queryParameter(name: string, type: Type, description: string, extra: Partial<Parameter> = {}): Parameter {
    return {
        parameterName: name,
        name,
        in: 'queryProp',
        required: false,
        description,
        type,
        extensions: [],
        ...extra,
    };
}

function pageLimit(): Parameter {
    return queryParameter(
        'page[limit]',
        INTEGER,
        `Maximum number of entries to return, 1 to ${MAX_PAGE_LIMIT}; a value outside is rejected with 400.`,
        {
            default: DEFAULT_PAGE_LIMIT,
            validators: { minimum: { value: 1 }, maximum: { value: MAX_PAGE_LIMIT } },
        },
    );
}

function pageOffset(): Parameter {
    return queryParameter('page[offset]', INTEGER, 'Number of entries to skip before the page starts.', {
        default: 0,
        validators: { minimum: { value: 0 } },
    });
}

const ONCE = 'Given at most once; any other `filter[...]` key is rejected with 400.';

/** Per `GET /runs` filter field: its query parameter, listed in the order of core-kit's fields. */
const RUN_FILTER_PARAMETERS: Record<RunListFilterField, () => Parameter> = {
    agent: () => queryParameter('filter[agent]', STRING, `The runs of one agent, by name. ${ONCE}`),
    createdAt: () => queryParameter('filter[createdAt]', STRING, [
        'The runs created from (`>=2026-11-01T00:00:00Z`) or until (`<=2026-11-07T23:59:59.999Z`) an ISO 8601 instant',
        'with a time and an offset, both bounds inclusive. Each bound at most once; for both, use the expression form',
        '`filter=and(gte(createdAt,\'...\'),lte(createdAt,\'...\'))`. A lower bound after the upper one is rejected with 400.',
    ].join(' ')),
    parent: () => queryParameter('filter[parent]', STRING, `The child runs of one run, by run id. ${ONCE}`),
    status: () => queryParameter('filter[status]', STRING, [
        'The runs in one status, or in any of a comma separated list (`queued,running`);',
        'repeated, the lists combine.',
        `Statuses: ${Object.values(RunStatus).join(', ')}.`,
    ].join(' ')),
    waiting: () => queryParameter(
        'filter[waiting]',
        { typeName: 'enum', members: [...RUN_LIST_WAIT_KINDS] },
        `The runs waiting on an approval, or on dispatched child runs. ${ONCE}`,
    ),
};

/**
 * Per `@DQuerySchema` name: the query parameters `parseRunListQuery`,
 * `parseKvListQuery` and `parseCollectionQuery` read, and the stream's
 * resume query and header. Filters are listed in the bracket form; the
 * expression form (`filter=eq(agent,'a')`) is named in the operation
 * descriptions.
 */
const QUERY_PARAMETERS: Record<string, () => Parameter[]> = {
    runs: () => [
        ...RUN_LIST_FILTER_FIELDS.map((field) => RUN_FILTER_PARAMETERS[field]()),
        queryParameter(
            'sort',
            { typeName: 'enum', members: RUN_LIST_SORT_FIELDS.flatMap((field) => [field, `-${field}`]) },
            'Order by creation time, ascending (the default) or descending.',
        ),
        pageLimit(),
        pageOffset(),
    ],
    kv: () => [pageLimit(), pageOffset()],
    // `parseAfter()` and `resolveLastStep()` in `src/runs/stream/helpers.ts`
    stream: () => [
        queryParameter('after', INTEGER, [
            'Resume after this step index, for clients that cannot set `Last-Event-ID`:',
            'the stream sends the current run, then only the steps after it.',
            'A non-negative integer given at most once; anything else is rejected with 400.',
        ].join(' '), { validators: { minimum: { value: 0 } } }),
        {
            ...queryParameter('Last-Event-ID', STRING, [
                'The `id` of the last `step.appended` event received (a step index), as an `EventSource` sends it on a reconnect:',
                'the stream sends the current run, then only the steps after it.',
                'A valid value wins over `after`; a value that is no non-negative integer is ignored.',
            ].join(' ')),
            in: 'header',
        },
    ],
    // `ModelController.deleteDefault()`
    modelDefault: () => [
        queryParameter('revision', STRING, 'The `revision` of the default read; left out when none was stored. Another one is rejected with 409.'),
    ],
    documents: () => [
        queryParameter('filter[<field>]', STRING, [
            'Not a literal name: one parameter per document field, `filter[color]=red&filter[qty]=3`,',
            'matching documents whose top-level field equals the value.',
            'The value of a field the collection\'s schema declares a string is read as text;',
            'any other value is read as a number or boolean where it parses as one, or as text in double quotes (`filter[color]="42"`).',
            '`null` is the null value on every field, the text only in double quotes.',
            'Each field at most once; only equality, no list; `filter[id]` and nested paths are rejected with 400.',
        ].join(' ')),
        pageLimit(),
    ],
};

const QUERY_SCHEMA_NAMES = Object.keys(QUERY_PARAMETERS).map((name) => `'${name}'`).join(', ');

const querySchemaHandler = method({
    match: { name: 'DQuerySchema', on: 'method' },
    apply: (ctx, draft) => {
        // an unknown or unresolvable name fails generation with trapi's CORE_DECORATOR_ARGUMENT_INVALID
        const build = requireArgument(ctx, 0, (argument) => {
            const name = readString(argument);

            return name !== undefined && Object.hasOwn(QUERY_PARAMETERS, name) ? QUERY_PARAMETERS[name] : undefined;
        }, `one of ${QUERY_SCHEMA_NAMES}`);

        if (!build) {
            throw new Error(`@DQuerySchema on '${draft.name}' needs a name.`);
        }

        draft.parameters.push(...build());
    },
});

const ERROR_SCHEMA = {
    type: 'object',
    description: 'The error body of every failing request; `code` carries the semantics, the status the severity.',
    properties: {
        status: {
            type: 'integer',
            description: 'The HTTP status code.',
        },
        code: {
            type: 'string',
            description: 'The error code (a chamvi `ErrorCode` or an HTTP error code); the value to branch on.',
        },
        message: {
            type: 'string',
            description: 'A human-readable summary; a generic line on a 5xx.',
        },
        issues: {
            type: 'array',
            description: 'The validation issues of a rejected request body or query.',
            items: { $ref: `#/components/schemas/${ERROR_ISSUE_SCHEMA_NAME}` },
        },
    },
    required: ['status', 'code', 'message'],
};

/** An `@ebec/core` `Issue`: an item, or a group of nested issues. */
const ERROR_ISSUE_SCHEMA = {
    type: 'object',
    properties: {
        type: {
            type: 'string',
            enum: ['item', 'group'],
        },
        code: {
            type: 'string',
            description: 'The issue code (a validup or rapiq code).',
        },
        message: { type: 'string' },
        path: {
            type: 'array',
            description: 'Where the issue is, from the root of the body or query.',
            items: { anyOf: [{ type: 'string' }, { type: 'integer' }] },
        },
        issues: {
            type: 'array',
            description: 'A group\'s nested issues.',
            items: { $ref: `#/components/schemas/${ERROR_ISSUE_SCHEMA_NAME}` },
        },
    },
    required: ['type', 'message', 'path'],
};

const ERROR_SCHEMA_REF: RefObjectType = {
    typeName: 'refObject',
    refName: ERROR_SCHEMA_NAME,
    properties: [],
    deprecated: false,
};

const DEFAULT_RESPONSE: Response = {
    name: 'default',
    status: 'default',
    description: 'The request failed; the body is the error object.',
    schema: ERROR_SCHEMA_REF,
};

export default defineConfig({
    metadata: {
        // the controller files, not the `controller/index.ts` barrels
        entryPoint: [
            'src/**/controller.ts',
            'src/**/controller/!(index).ts',
        ],
        preset: {
            name: 'chamvi',
            extends: ['@routup/decorators/preset'],
            // `@isInt` on a body property documents an `integer`
            parameterJsDoc: [parameterJsDoc({
                match: { tag: 'isInt' }, 
                marker: { numeric: NumericKind.Int }, 
                apply: () => {}, 
            })],
            methods: [querySchemaHandler],
        },
        tsconfig: 'tsconfig.json',
        // the cache key ignores this file, so an edit here would serve a stale document
        cache: false,
    },
    swagger: {
        version: 'v3.2',
        data: {
            name: '@chamvi/http',
            version: PACKAGE.version,
            description: [
                'The REST API of a chamvi app: health, runs, agents and their state, connections.',
                'The MCP endpoint and the channel routes (`/channels/...`) are outside this document;',
                'routes an app adds appear when the app contributes an OpenAPI document of them.',
            ].join(' '),
            operationIdStrategy: 'path',
            responses: [DEFAULT_RESPONSE],
            securityDefinitions: {
                bearer: {
                    type: 'http',
                    scheme: 'bearer',
                },
            },
            extra: {
                components: {
                    schemas: {
                        [ERROR_SCHEMA_NAME]: ERROR_SCHEMA,
                        [ERROR_ISSUE_SCHEMA_NAME]: ERROR_ISSUE_SCHEMA,
                    },
                },
            },
        },
    },
    output: { path: 'dist/swagger.json' },
});
