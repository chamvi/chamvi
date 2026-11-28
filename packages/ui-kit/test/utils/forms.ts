/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import vuecs from '@vuecs/core';
import installForms from '@vuecs/forms';
import type { App } from 'vue';
import uiKitTheme from '@chamvi/ui-kit-theme';
import { installValidation } from '../../src/core/vuecs/validation.ts';

/** What mountPage installs for a form: vuecs with the kit's theme, its form components, the validation messages. */
export function installFormKit(app: App): void {
    app.use(vuecs, { themes: [uiKitTheme()] });
    app.use(installForms);
    installValidation(app);
}
