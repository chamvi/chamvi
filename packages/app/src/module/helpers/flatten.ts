/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { InvalidAgentDefinitionError } from '@chamvi/core';
import type { IModule } from 'orkos';
import { isObject } from 'smob';

function isModule(value: unknown): value is IModule {
    return isObject(value) &&
        typeof value.name === 'string' &&
        value.name.length > 0 &&
        typeof value.setup === 'function';
}

/**
 * `modules` with their sub-modules (`IModule.modules`) as one list: a
 * sub-module comes before the module that brings it, and one instance brought
 * more than once is listed once. Throws InvalidAgentDefinitionError for a
 * non-module or a name two modules have (internal).
 */
export function flattenModules(modules: unknown): IModule[] {
    const byName = new Map<string, IModule>();
    const output: IModule[] = [];

    const visit = (input: unknown, path: string, nested: boolean): void => {
        if (!Array.isArray(input)) {
            throw new InvalidAgentDefinitionError(`${path} must be an array of IModule instances.`);
        }

        input.forEach((module: unknown, index) => {
            // orkos would import() a string, and config or store are real npm packages
            if (!isModule(module)) {
                throw new InvalidAgentDefinitionError(`${path}[${index}] must be an IModule instance.`);
            }

            const known = byName.get(module.name);

            if (nested && known === module) {
                return;
            }

            if (known) {
                throw new InvalidAgentDefinitionError(`Two modules are named "${module.name}".`);
            }

            // before its sub-modules: a module that brings itself ends here
            byName.set(module.name, module);

            if (module.modules !== undefined) {
                visit(module.modules, `${path}[${index}].modules`, true);
            }

            output.push(module);
        });
    };

    visit(modules, 'modules', false);

    return output;
}
