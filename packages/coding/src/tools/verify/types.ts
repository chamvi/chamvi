/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

/** The root files that exist, by name: the text of `VERIFY_TEXT_FILES`, else an empty string. */
export type RootFiles = Readonly<Record<string, string>>;

export type VerifyCommand = {
    name: string;
    /** A shell command line; never holds text of the repository but a major version. */
    command: string;
};

/** A binary a check needs and the mise tool that brings it. */
export type ToolNeed = {
    binary: string;
    tool: string;
};

export type Ecosystem = {
    /** In order: the JDK before the build tool. */
    needs: ToolNeed[];
    commands: string[];
};
