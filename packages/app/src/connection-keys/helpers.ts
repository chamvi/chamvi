/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { IModule } from 'orkos';
import { ModuleName } from '../module/constants.ts';

const dependencyNames = (module: IModule): string[] => (module.dependencies ?? [])
    .map((dependency) => (typeof dependency === 'string' ? dependency : dependency.name));

/** The app's config and store modules with what they depend on, in the app's order: nothing else is set up. */
export function selectStoreModules(modules: readonly IModule[]): IModule[] {
    const byName = new Map(modules.map((module) => [module.name, module]));
    const selected = new Set<IModule>();
    const pending: string[] = [ModuleName.CONFIG, ModuleName.STORE];

    for (let name = pending.pop(); name !== undefined; name = pending.pop()) {
        const module = byName.get(name);

        // a missing dependency is orkos' error
        if (module && !selected.has(module)) {
            selected.add(module);
            pending.push(...dependencyNames(module));
        }
    }

    return modules.filter((module) => selected.has(module));
}
