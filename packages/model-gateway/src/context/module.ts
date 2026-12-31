/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { inject } from '@chamvi/core';
import type { IContextProvider, StateSchema, ToolContext } from '@chamvi/core';
import type { IModelGateway, RunTokenHandle, RunTokenOptions } from '../gateway/types.ts';
import { MODEL_GATEWAY_CONTEXT } from './constants.ts';

/** Provides `gateway` to every tool of the engine's runs. */
export function provideModelGatewayContext(provider: IContextProvider, gateway: IModelGateway): void {
    provider.provide(MODEL_GATEWAY_CONTEXT, gateway);
}

/**
 * A token for the executing tool call: whoever holds it can call the named
 * models through the gateway, up to `maxTokens`, until it is closed or
 * expires. Close it when the work ends. Throws InvalidRunStateError outside
 * a tool call, ContextNotProvidedError (naming `model-gateway`) without
 * `modelGatewayModule()`, InvalidAgentDefinitionError for a provider the
 * gateway cannot serve.
 */
export async function issueRunToken<S extends StateSchema = StateSchema>(ctx: ToolContext<S>, options: RunTokenOptions): Promise<RunTokenHandle> {
    return inject(ctx, MODEL_GATEWAY_CONTEXT).issue(ctx, options);
}
