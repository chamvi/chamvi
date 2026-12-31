import{_ as n,o as a,c as e,a2 as l}from"./chunks/framework.BdhRBppZ.js";const d=JSON.parse('{"title":"@chamvi/github","description":"","frontmatter":{},"headers":[],"relativePath":"reference/github.md","filePath":"reference/github.md","lastUpdated":1798739460000}'),p={name:"reference/github.md"};function o(t,s,c,r,i,E){return a(),e("div",null,[...s[0]||(s[0]=[l(`<h1 id="chamvi-github" tabindex="-1">@chamvi/github <a class="header-anchor" href="#chamvi-github" aria-label="Permalink to &quot;@chamvi/github&quot;">​</a></h1><p>The GitHub channel (webhook deliveries in, issue comments out) and GitHub tools for chamvi agents. The public API of <code>packages/github/src/index.ts</code>.</p><div class="language-bash"><button title="Copy Code" class="copy"></button><span class="lang">bash</span><pre class="shiki chamvi vp-code" tabindex="0"><code><span class="line"><span style="color:#E3E5EA;">npm </span><span style="color:#E7C58C;">install</span><span style="color:#E7C58C;"> @chamvi/github</span><span style="color:#E7C58C;"> @chamvi/http</span><span style="color:#E7C58C;"> @chamvi/core</span><span style="color:#E7C58C;"> ai</span><span style="color:#E7C58C;"> --save</span></span></code></pre></div><p><code>@chamvi/core</code>, <code>@chamvi/http</code> and <code>ai</code> are peer dependencies. See <a href="/deployment/github-app">GitHub App</a> for setup and behaviour.</p><h2 id="creategithubapp" tabindex="-1">createGithubApp <a class="header-anchor" href="#creategithubapp" aria-label="Permalink to &quot;createGithubApp&quot;">​</a></h2><div class="language-ts"><button title="Copy Code" class="copy"></button><span class="lang">ts</span><pre class="shiki chamvi vp-code" tabindex="0"><code><span class="line"><span style="color:#8EA7FF;">function</span><span style="color:#E3E5EA;"> createGithubApp(options: GithubAppOptions): IGithubApp;</span></span>
<span class="line"></span>
<span class="line"><span style="color:#8EA7FF;">const</span><span style="color:#E3E5EA;"> DEFAULT_GITHUB_API_URL: </span><span style="color:#E7C58C;">&#39;https://api.github.com&#39;</span><span style="color:#E3E5EA;">;</span></span>
<span class="line"><span style="color:#8EA7FF;">const</span><span style="color:#E3E5EA;"> INSTALLATION_CACHE_TTL_MS: </span><span style="color:#E7C58C;">600_000</span><span style="color:#E3E5EA;">;</span></span></code></pre></div><p>Throws <code>InvalidAgentDefinitionError</code> for an empty <code>appId</code>, a key that is no RSA private key, an empty webhook secret, an <code>installationId</code> that is no positive integer, a <code>baseUrl</code> that is no absolute https URL without query (empty means <code>https://api.github.com</code>) and a <code>slug</code> that is not the App&#39;s lower-case slug (<code>^[a-z0-9]+(-[a-z0-9]+)*$</code>, as in the App&#39;s URL; a miscased one would silently disable the self guard).</p><div class="language-ts"><button title="Copy Code" class="copy"></button><span class="lang">ts</span><pre class="shiki chamvi vp-code" tabindex="0"><code><span class="line"><span style="color:#80858F;">/*</span></span>
<span class="line"><span style="color:#80858F;"> * Copyright (c) 2026.</span></span>
<span class="line"><span style="color:#80858F;"> * Author Peter Placzek (tada5hi)</span></span>
<span class="line"><span style="color:#80858F;"> * For the full copyright and license information,</span></span>
<span class="line"><span style="color:#80858F;"> * view the LICENSE file that was distributed with this source code.</span></span>
<span class="line"><span style="color:#80858F;"> */</span></span>
<span class="line"></span>
<span class="line"><span style="color:#8EA7FF;">import</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> { ToolSet } </span><span style="color:#8EA7FF;">from</span><span style="color:#E7C58C;"> &#39;ai&#39;</span><span style="color:#E3E5EA;">;</span></span>
<span class="line"><span style="color:#8EA7FF;">import</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> { IClock } </span><span style="color:#8EA7FF;">from</span><span style="color:#E7C58C;"> &#39;@chamvi/core&#39;</span><span style="color:#E3E5EA;">;</span></span>
<span class="line"><span style="color:#8EA7FF;">import</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> { PaginatedOctokit } </span><span style="color:#8EA7FF;">from</span><span style="color:#E7C58C;"> &#39;./helpers/index.ts&#39;</span><span style="color:#E3E5EA;">;</span></span>
<span class="line"></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> GithubAppOptions = {</span></span>
<span class="line"><span style="color:#E3E5EA;">    appId: string | number;</span></span>
<span class="line"><span style="color:#80858F;">    /** PEM (PKCS#1 or PKCS#8); literal &quot;\\n&quot; sequences become newlines. */</span></span>
<span class="line"><span style="color:#E3E5EA;">    privateKey: string;</span></span>
<span class="line"><span style="color:#80858F;">    /** Several during a secret rotation; a delivery verifies under any. */</span></span>
<span class="line"><span style="color:#E3E5EA;">    webhookSecret: string | </span><span style="color:#8EA7FF;">readonly</span><span style="color:#E3E5EA;"> string[];</span></span>
<span class="line"><span style="color:#80858F;">    /** For runs not started by a delivery (cron, http, mcp) and comments on their behalf. */</span></span>
<span class="line"><span style="color:#E3E5EA;">    installationId?: number;</span></span>
<span class="line"><span style="color:#80858F;">    /** The App&#39;s slug; skips \`GET /app\` for the bot login. */</span></span>
<span class="line"><span style="color:#E3E5EA;">    slug?: string;</span></span>
<span class="line"><span style="color:#80858F;">    /** Default DEFAULT_GITHUB_API_URL (&#39;https://api.github.com&#39;). */</span></span>
<span class="line"><span style="color:#E3E5EA;">    baseUrl?: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">    clock?: IClock;</span></span>
<span class="line"><span style="color:#E3E5EA;">    fetch?: </span><span style="color:#8EA7FF;">typeof</span><span style="color:#E3E5EA;"> globalThis.fetch;</span></span>
<span class="line"><span style="color:#80858F;">    /** Opt in to file proposals, limited to these repositories and repository-relative globs. */</span></span>
<span class="line"><span style="color:#E3E5EA;">    proposals?: GithubProposalsOptions;</span></span>
<span class="line"><span style="color:#E3E5EA;">};</span></span>
<span class="line"></span>
<span class="line"><span style="color:#80858F;">/** The allowlist for \`github_propose_change\`; \`.github/**\` is always forbidden. */</span></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> GithubProposalsOptions = {</span></span>
<span class="line"><span style="color:#E3E5EA;">    repos: Record&lt;string, { paths: </span><span style="color:#8EA7FF;">readonly</span><span style="color:#E3E5EA;"> string[] }&gt;;</span></span>
<span class="line"><span style="color:#E3E5EA;">};</span></span>
<span class="line"></span>
<span class="line"><span style="color:#80858F;">/** An Octokit (\`@octokit/core\` with \`paginate\`). */</span></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> GithubOctokit = InstanceType&lt;</span><span style="color:#8EA7FF;">typeof</span><span style="color:#E3E5EA;"> PaginatedOctokit&gt;;</span></span>
<span class="line"></span>
<span class="line"><span style="color:#80858F;">/** GitHub App permissions of a token, e.g. \`{ contents: &#39;write&#39;, workflows: &#39;write&#39; }\`. */</span></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> GithubPermissions = Record&lt;string, </span><span style="color:#E7C58C;">&#39;read&#39;</span><span style="color:#E3E5EA;"> | </span><span style="color:#E7C58C;">&#39;write&#39;</span><span style="color:#E3E5EA;">&gt;;</span></span>
<span class="line"></span>
<span class="line"><span style="color:#80858F;">/** A short-lived token of one repository (\`IGithubApp.repositoryToken\`). */</span></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> GithubRepositoryToken = {</span></span>
<span class="line"><span style="color:#E3E5EA;">    token: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">    expiresAt: Date;</span></span>
<span class="line"><span style="color:#E3E5EA;">};</span></span>
<span class="line"></span>
<span class="line"><span style="color:#80858F;">/** The App&#39;s bot as a git commit identity. */</span></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> GithubBotIdentity = {</span></span>
<span class="line"><span style="color:#80858F;">    /** \`&lt;slug&gt;[bot]\`. */</span></span>
<span class="line"><span style="color:#E3E5EA;">    name: string;</span></span>
<span class="line"><span style="color:#80858F;">    /** \`&lt;bot user id&gt;+&lt;slug&gt;[bot]@users.noreply.github.com\`, which GitHub links to the bot. */</span></span>
<span class="line"><span style="color:#E3E5EA;">    email: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">};</span></span>
<span class="line"></span>
<span class="line"><span style="color:#80858F;">/** An installation of the App (\`IGithubApp.installations()\`). */</span></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> GithubInstallation = {</span></span>
<span class="line"><span style="color:#E3E5EA;">    id: number;</span></span>
<span class="line"><span style="color:#80858F;">    /** The account login, e.g. \`tada5hi\` or an org. */</span></span>
<span class="line"><span style="color:#E3E5EA;">    account: string;</span></span>
<span class="line"><span style="color:#80858F;">    /** \`User\` or \`Organization\`. */</span></span>
<span class="line"><span style="color:#E3E5EA;">    accountType: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">    repositorySelection: </span><span style="color:#E7C58C;">&#39;all&#39;</span><span style="color:#E3E5EA;"> | </span><span style="color:#E7C58C;">&#39;selected&#39;</span><span style="color:#E3E5EA;">;</span></span>
<span class="line"><span style="color:#E3E5EA;">    permissions: GithubPermissions;</span></span>
<span class="line"><span style="color:#80858F;">    /** Whether the account suspended the App (\`suspended_at\` set): its token exchange answers 403. */</span></span>
<span class="line"><span style="color:#E3E5EA;">    suspended: boolean;</span></span>
<span class="line"><span style="color:#E3E5EA;">};</span></span>
<span class="line"></span>
<span class="line"><span style="color:#80858F;">/** A merge method of \`github_merge_pull_request\`. */</span></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> GithubMergeMethod = </span><span style="color:#E7C58C;">&#39;merge&#39;</span><span style="color:#E3E5EA;"> | </span><span style="color:#E7C58C;">&#39;squash&#39;</span><span style="color:#E3E5EA;"> | </span><span style="color:#E7C58C;">&#39;rebase&#39;</span><span style="color:#E3E5EA;">;</span></span>
<span class="line"></span>
<span class="line"><span style="color:#80858F;">/** Options of \`IGithubApp.writeTools()\`. */</span></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> GithubWriteToolsOptions = {</span></span>
<span class="line"><span style="color:#80858F;">    /** The merge method when a call names none (default DEFAULT_MERGE_METHOD, \`squash\`). */</span></span>
<span class="line"><span style="color:#E3E5EA;">    mergeMethod?: GithubMergeMethod;</span></span>
<span class="line"><span style="color:#E3E5EA;">};</span></span>
<span class="line"></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> interface</span><span style="color:#E3E5EA;"> IGithubApp {</span></span>
<span class="line"><span style="color:#8EA7FF;">    readonly</span><span style="color:#E3E5EA;"> appId: string;</span></span>
<span class="line"><span style="color:#8EA7FF;">    readonly</span><span style="color:#E3E5EA;"> installationId?: number;</span></span>
<span class="line"><span style="color:#80858F;">    /** An Octokit authenticated as the installation (cached token). */</span></span>
<span class="line"><span style="color:#E3E5EA;">    octokit(installationId: number): Promise&lt;GithubOctokit&gt;;</span></span>
<span class="line"><span style="color:#80858F;">    /** \`&lt;slug&gt;[bot]\`, from \`slug\` or one \`GET /app\`; cached, single-flight. */</span></span>
<span class="line"><span style="color:#E3E5EA;">    botLogin(): Promise&lt;string&gt;;</span></span>
<span class="line"><span style="color:#80858F;">    /**</span></span>
<span class="line"><span style="color:#80858F;">     * The bot as a commit identity (\`GET /users/&lt;login&gt;\` for its user id,</span></span>
<span class="line"><span style="color:#80858F;">     * once; a failure is not cached), e.g. the workspace manager&#39;s \`author\`.</span></span>
<span class="line"><span style="color:#80858F;">     */</span></span>
<span class="line"><span style="color:#E3E5EA;">    botIdentity(): Promise&lt;GithubBotIdentity&gt;;</span></span>
<span class="line"><span style="color:#80858F;">    /**</span></span>
<span class="line"><span style="color:#80858F;">     * A token limited to one repository and \`permissions\` (the deferred</span></span>
<span class="line"><span style="color:#80858F;">     * scoped token of plan 014): the App&#39;s installation on the repository</span></span>
<span class="line"><span style="color:#80858F;">     * (\`GET /repos/{owner}/{repo}/installation\`), then an exchange with</span></span>
<span class="line"><span style="color:#80858F;">     * \`repositories: [repo]\`. Cached per repository and permissions until 5</span></span>
<span class="line"><span style="color:#80858F;">     * minutes before it expires, concurrent callers share one exchange, a</span></span>
<span class="line"><span style="color:#80858F;">     * failure is not cached. Undefined when the App is not installed there.</span></span>
<span class="line"><span style="color:#80858F;">     */</span></span>
<span class="line"><span style="color:#E3E5EA;">    repositoryToken(target: { owner: string; repo: string }, options: { permissions: GithubPermissions }): Promise&lt;GithubRepositoryToken | undefined&gt;;</span></span>
<span class="line"><span style="color:#80858F;">    /**</span></span>
<span class="line"><span style="color:#80858F;">     * The App&#39;s installation on the repository (App JWT \`GET</span></span>
<span class="line"><span style="color:#80858F;">     * /repos/{owner}/{repo}/installation\`), cached per lower-cased</span></span>
<span class="line"><span style="color:#80858F;">     * \`owner/repo\` for INSTALLATION_CACHE_TTL_MS on the clock; concurrent</span></span>
<span class="line"><span style="color:#80858F;">     * callers share one lookup. Undefined (not cached) when the App is not</span></span>
<span class="line"><span style="color:#80858F;">     * installed there; a failure is a \`github_request\` ChamviError and not</span></span>
<span class="line"><span style="color:#80858F;">     * cached.</span></span>
<span class="line"><span style="color:#80858F;">     */</span></span>
<span class="line"><span style="color:#E3E5EA;">    installationFor(target: { owner: string; repo: string }): Promise&lt;number | undefined&gt;;</span></span>
<span class="line"><span style="color:#80858F;">    /**</span></span>
<span class="line"><span style="color:#80858F;">     * The whole installation \`installationFor()\` looked up (account,</span></span>
<span class="line"><span style="color:#80858F;">     * permissions), from the same cache; undefined where the App is not</span></span>
<span class="line"><span style="color:#80858F;">     * installed.</span></span>
<span class="line"><span style="color:#80858F;">     */</span></span>
<span class="line"><span style="color:#E3E5EA;">    repositoryInstallation(target: { owner: string; repo: string }): Promise&lt;GithubInstallation | undefined&gt;;</span></span>
<span class="line"><span style="color:#80858F;">    /** Every installation of the App (\`GET /app/installations\`, paginated), not cached. */</span></span>
<span class="line"><span style="color:#E3E5EA;">    installations(): Promise&lt;GithubInstallation[]&gt;;</span></span>
<span class="line"><span style="color:#80858F;">    /** \`sha256=&lt;hex&gt;\` of the raw body under any webhook secret, compared in constant time. */</span></span>
<span class="line"><span style="color:#E3E5EA;">    verifySignature(body: Uint8Array, signature: string | null): boolean;</span></span>
<span class="line"><span style="color:#80858F;">    /**</span></span>
<span class="line"><span style="color:#80858F;">     * The read-only tools (\`github_get_issue\`, \`github_search_issues\`,</span></span>
<span class="line"><span style="color:#80858F;">     * \`github_list_pull_requests\`, ...), each acting as the installation of</span></span>
<span class="line"><span style="color:#80858F;">     * the repository it names.</span></span>
<span class="line"><span style="color:#80858F;">     */</span></span>
<span class="line"><span style="color:#E3E5EA;">    readTools(): ToolSet;</span></span>
<span class="line"><span style="color:#80858F;">    /**</span></span>
<span class="line"><span style="color:#80858F;">     * The write tools (\`github_add_labels\`, \`github_create_comment\`,</span></span>
<span class="line"><span style="color:#80858F;">     * \`github_close_issue\`, \`github_create_issue\`,</span></span>
<span class="line"><span style="color:#80858F;">     * \`github_create_pull_request\`, \`github_merge_pull_request\`), effect</span></span>
<span class="line"><span style="color:#80858F;">     * tools applied at most once per run. An unknown \`mergeMethod\` is an</span></span>
<span class="line"><span style="color:#80858F;">     * InvalidAgentDefinitionError.</span></span>
<span class="line"><span style="color:#80858F;">     */</span></span>
<span class="line"><span style="color:#E3E5EA;">    writeTools(options?: GithubWriteToolsOptions): ToolSet;</span></span>
<span class="line"><span style="color:#E3E5EA;">}</span></span>
<span class="line"></span>
<span class="line"><span style="color:#80858F;">/** An \`IGithubApp\` whose real App arrives later (\`createDeferredGithubApp()\`). */</span></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> interface</span><span style="color:#E3E5EA;"> IDeferredGithubApp </span><span style="color:#8EA7FF;">extends</span><span style="color:#E3E5EA;"> IGithubApp {</span></span>
<span class="line"><span style="color:#80858F;">    /** Whether an App is bound. */</span></span>
<span class="line"><span style="color:#8EA7FF;">    readonly</span><span style="color:#E3E5EA;"> configured: boolean;</span></span>
<span class="line"><span style="color:#80858F;">    /**</span></span>
<span class="line"><span style="color:#80858F;">     * The App every call goes to from now on, replacing an earlier one. A tool</span></span>
<span class="line"><span style="color:#80858F;">     * call in flight finishes on the App it started with.</span></span>
<span class="line"><span style="color:#80858F;">     */</span></span>
<span class="line"><span style="color:#E3E5EA;">    bind(app: IGithubApp): void;</span></span>
<span class="line"><span style="color:#80858F;">    /** Back to not configured. */</span></span>
<span class="line"><span style="color:#E3E5EA;">    unbind(): void;</span></span>
<span class="line"><span style="color:#80858F;">    /** The bound App itself, for work of several requests outside a tool call; the facade while none is bound. */</span></span>
<span class="line"><span style="color:#E3E5EA;">    current(): IGithubApp;</span></span>
<span class="line"><span style="color:#E3E5EA;">}</span></span>
<span class="line"></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> DeferredGithubAppOptions = ({</span></span>
<span class="line"><span style="color:#80858F;">    /** The connection named by the not-configured errors. */</span></span>
<span class="line"><span style="color:#E3E5EA;">    connection: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">} | {</span></span>
<span class="line"><span style="color:#80858F;">    /** An agent no GitHub connection serves: the errors name it, never a connection. */</span></span>
<span class="line"><span style="color:#E3E5EA;">    agent: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">}) &amp; {</span></span>
<span class="line"><span style="color:#80858F;">    /** Validated now, so the write tools can carry the proposal tool before the App exists. */</span></span>
<span class="line"><span style="color:#E3E5EA;">    proposals?: GithubProposalsOptions;</span></span>
<span class="line"><span style="color:#E3E5EA;">};</span></span></code></pre></div><p><code>installationFor({ owner, repo })</code> answers the App&#39;s installation on a repository (App JWT, cached per lower-cased <code>owner/repo</code> for <code>INSTALLATION_CACHE_TTL_MS</code> on the clock, concurrent callers sharing one lookup; <code>undefined</code>, not cached, where the App is not installed); <code>repositoryInstallation({ owner, repo })</code> answers the whole installation of that lookup (<code>GithubInstallation</code>, permissions included) from the same cache; <code>installations()</code> lists every installation (<code>GET /app/installations</code>, not cached). <code>writeTools({ mergeMethod })</code> throws <code>InvalidAgentDefinitionError</code> for a method outside <code>MERGE_METHODS</code>.</p><div class="language-ts"><button title="Copy Code" class="copy"></button><span class="lang">ts</span><pre class="shiki chamvi vp-code" tabindex="0"><code><span class="line"><span style="color:#8EA7FF;">const</span><span style="color:#E3E5EA;"> GITHUB_REQUEST_ERROR_CODE: </span><span style="color:#E7C58C;">&#39;github_request&#39;</span><span style="color:#E3E5EA;">;</span></span>
<span class="line"><span style="color:#8EA7FF;">const</span><span style="color:#E3E5EA;"> REPO_PATTERN: string; </span><span style="color:#80858F;">// &#39;^([\\\\w.-]*[\\\\w-][\\\\w.-]*)/([\\\\w.-]*[\\\\w-][\\\\w.-]*)$&#39;</span></span></code></pre></div><p><code>GITHUB_REQUEST_ERROR_CODE</code> is the <code>code</code> of every failed GitHub request (the tools&#39; errors and the channel&#39;s send failures); <code>REPO_PATTERN</code> is the <code>owner/name</code> rule the tools apply (GitHub&#39;s name characters, each segment with one that is not a dot, so <code>.</code> and <code>..</code> never fold the URL into another API path). Build a <code>RegExp</code> from it.</p><h2 id="githubchannel" tabindex="-1">githubChannel <a class="header-anchor" href="#githubchannel" aria-label="Permalink to &quot;githubChannel&quot;">​</a></h2><div class="language-ts"><button title="Copy Code" class="copy"></button><span class="lang">ts</span><pre class="shiki chamvi vp-code" tabindex="0"><code><span class="line"><span style="color:#8EA7FF;">function</span><span style="color:#E3E5EA;"> githubChannel(options: GithubChannelOptions): GithubChannel; </span><span style="color:#80858F;">// IChannel with in and out, plus on() and to() bound to its name</span></span>
<span class="line"></span>
<span class="line"><span style="color:#8EA7FF;">const</span><span style="color:#E3E5EA;"> GITHUB_CHANNEL_NAME: </span><span style="color:#E7C58C;">&#39;github&#39;</span><span style="color:#E3E5EA;">;</span></span>
<span class="line"><span style="color:#8EA7FF;">const</span><span style="color:#E3E5EA;"> GITHUB_CHANNEL_TIMEOUT_MS: </span><span style="color:#E7C58C;">30_000</span><span style="color:#E3E5EA;">;</span></span>
<span class="line"><span style="color:#8EA7FF;">const</span><span style="color:#E3E5EA;"> COMMENT_BODY_MAX_LENGTH: </span><span style="color:#E7C58C;">60_000</span><span style="color:#E3E5EA;">;</span></span></code></pre></div><div class="language-ts"><button title="Copy Code" class="copy"></button><span class="lang">ts</span><pre class="shiki chamvi vp-code" tabindex="0"><code><span class="line"><span style="color:#80858F;">/** What \`approvalUrl\` gets: ids only, never a token. */</span></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> GithubApprovalRef = {</span></span>
<span class="line"><span style="color:#E3E5EA;">    runId: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">    approvalId: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">    agent: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">};</span></span>
<span class="line"></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> GithubChannelOptions = {</span></span>
<span class="line"><span style="color:#E3E5EA;">    app: IGithubApp;</span></span>
<span class="line"><span style="color:#80858F;">    /** The channel name; default \`&#39;github&#39;\`. A second instance needs its own. */</span></span>
<span class="line"><span style="color:#E3E5EA;">    name?: string;</span></span>
<span class="line"><span style="color:#80858F;">    /** Persistent-comment coordination: the engine&#39;s lock service (\`engine.lockService\`), shared across replicas. */</span></span>
<span class="line"><span style="color:#E3E5EA;">    locks: Pick&lt;ILockService, </span><span style="color:#E7C58C;">&#39;acquire&#39;</span><span style="color:#E3E5EA;"> | </span><span style="color:#E7C58C;">&#39;release&#39;</span><span style="color:#E3E5EA;">&gt;;</span></span>
<span class="line"><span style="color:#80858F;">    /** Logins mentioned at the top of every comment (without \`@\`). */</span></span>
<span class="line"><span style="color:#E3E5EA;">    mention?: string | </span><span style="color:#8EA7FF;">readonly</span><span style="color:#E3E5EA;"> string[];</span></span>
<span class="line"><span style="color:#80858F;">    /**</span></span>
<span class="line"><span style="color:#80858F;">     * A link to the approval in the chamvi UI, e.g.</span></span>
<span class="line"><span style="color:#80858F;">     * \`https://&lt;app&gt;/ui/approvals?run=&lt;runId&gt;&amp;approval=&lt;approvalId&gt;\`, where the</span></span>
<span class="line"><span style="color:#80858F;">     * signed-in owner answers it; it carries no token.</span></span>
<span class="line"><span style="color:#80858F;">     */</span></span>
<span class="line"><span style="color:#E3E5EA;">    approvalUrl?: (ref: GithubApprovalRef) </span><span style="color:#8EA7FF;">=&gt;</span><span style="color:#E3E5EA;"> string;</span></span>
<span class="line"><span style="color:#80858F;">    /** Bound of one comment send; default \`GITHUB_CHANNEL_TIMEOUT_MS\` (30 s). */</span></span>
<span class="line"><span style="color:#E3E5EA;">    timeoutMs?: number;</span></span>
<span class="line"><span style="color:#80858F;">    /** Bytes a delivery may have (413 above); default 1 MiB. */</span></span>
<span class="line"><span style="color:#E3E5EA;">    bodyLimit?: number;</span></span>
<span class="line"><span style="color:#80858F;">    /**</span></span>
<span class="line"><span style="color:#80858F;">     * Receives each agent a delivery could not be dispatched to (a throwing</span></span>
<span class="line"><span style="color:#80858F;">     * filter or key function, a refused key, a failed dispatch); the delivery</span></span>
<span class="line"><span style="color:#80858F;">     * is then answered 500. Default \`console.error(&#39;[chamvi]&#39;, error)\`.</span></span>
<span class="line"><span style="color:#80858F;">     */</span></span>
<span class="line"><span style="color:#E3E5EA;">    onError?: (error: unknown) </span><span style="color:#8EA7FF;">=&gt;</span><span style="color:#E3E5EA;"> void;</span></span>
<span class="line"><span style="color:#E3E5EA;">    clock?: IClock;</span></span>
<span class="line"><span style="color:#E3E5EA;">};</span></span>
<span class="line"></span>
<span class="line"><span style="color:#80858F;">/** The GitHub channel: deliveries \`in\`, issue and pull request comments \`out\`, with \`on()\` and \`to()\` bound to its name. */</span></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> GithubChannel = IChannel&lt;ChannelRequest, Response&gt; &amp; GithubSubscriber;</span></span></code></pre></div><p>Every option is checked when <code>githubChannel()</code> is called (<code>InvalidAgentDefinitionError</code>). Register the channel on the engine and list it in <code>createHttpApp({ channels })</code>, which serves its <code>in</code> at <code>POST /channels/&lt;name&gt;</code> (the deliveries: signature, self guard, one run per matching agent, <code>202</code> with a <code>GithubWebhookResult</code>). Its <code>out(message, address)</code> comments on the issue or pull request <code>address</code> names (<code>owner/repo#n</code>, else a <code>ValidationError</code>), deduplicated by the marker <code>effectMarker(message.key)</code>. An approval with options lists them fenced as <code>- &lt;id&gt;: &lt;label&gt;</code> under <code>Options (choose one):</code> (or <code>Options (choose one or more):</code>), the body is cut by that block&#39;s length, and the link line reads <code>Choose and approve or deny: &lt;link&gt;</code>. See <a href="/deployment/github-app">GitHub App</a> for both directions.</p><p>Send <code>emit({ body, slot: &#39;status&#39; })</code> or <code>approve({ title, slot: &#39;status&#39; })</code> to create/update one persistent comment per GitHub App, repository, issue/PR, channel, agent and named slot. <code>slot</code> must be a non-empty, well-formed Unicode string without NUL characters; omitting it appends an ordinary comment. A channel and agent can mix ordinary comments and multiple slots. Approval slots survive notification retries and recovery. <code>locks: Pick&lt;LockService, &#39;acquire&#39; | &#39;release&#39;&gt;</code> (required) coordinates slot lookup and write: pass <code>engine.lockService</code>; <code>githubModule()</code> supplies the app&#39;s lock service. A busy slot is waited for with backoff within <code>timeoutMs</code>, then fails with <code>github_request</code> for retry; the lock release runs in the background (failures to <code>onError</code>) and never fails a delivered comment. Persistent lookup has no time cutoff and pages every comment (no durable comment id cache), so very long threads can outlast <code>timeoutMs</code>; it requires the stable marker and App bot identity, and PATCH errors never create a replacement in the same attempt. See <a href="/deployment/github-app#persistent-status-comments">persistent status comments</a> for replica and ordering limits.</p><div class="language-ts"><button title="Copy Code" class="copy"></button><span class="lang">ts</span><pre class="shiki chamvi vp-code" tabindex="0"><code><span class="line"><span style="color:#80858F;">/*</span></span>
<span class="line"><span style="color:#80858F;"> * Copyright (c) 2026.</span></span>
<span class="line"><span style="color:#80858F;"> * Author Peter Placzek (tada5hi)</span></span>
<span class="line"><span style="color:#80858F;"> * For the full copyright and license information,</span></span>
<span class="line"><span style="color:#80858F;"> * view the LICENSE file that was distributed with this source code.</span></span>
<span class="line"><span style="color:#80858F;"> */</span></span>
<span class="line"></span>
<span class="line"><span style="color:#80858F;">/** The \`202\` answer to a delivery: the run each matching agent got (deduplicated on a redelivery). */</span></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> GithubWebhookResult = {</span></span>
<span class="line"><span style="color:#E3E5EA;">    delivery: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">    runs: Array&lt;{</span></span>
<span class="line"><span style="color:#E3E5EA;">        agent: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">        runId: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">        deduplicated: boolean;</span></span>
<span class="line"><span style="color:#E3E5EA;">    }&gt;;</span></span>
<span class="line"><span style="color:#E3E5EA;">};</span></span></code></pre></div><h2 id="github-on-github-to" tabindex="-1">github.on, github.to <a class="header-anchor" href="#github-on-github-to" aria-label="Permalink to &quot;github.on, github.to&quot;">​</a></h2><div class="language-ts"><button title="Copy Code" class="copy"></button><span class="lang">ts</span><pre class="shiki chamvi vp-code" tabindex="0"><code><span class="line"><span style="color:#8EA7FF;">const</span><span style="color:#E3E5EA;"> github: GithubSubscriber; </span><span style="color:#80858F;">// github.on(events, options?), github.to({ repo, number }) for the channel named &#39;github&#39;</span></span></code></pre></div><p><code>github.on()</code> throws <code>InvalidAgentDefinitionError</code> without events or for an event that is not <code>name</code> or <code>name.action</code> (lower case letters, digits and underscores, e.g. <code>projects_v2_item.created</code>), and for a <code>selfEvents</code> entry of that shape naming <code>issue_comment</code>, <code>issues</code> or <code>pull_request_review_comment</code> (the bot&#39;s own comment would start the agent again). A bot-sent delivery starts each agent&#39;s first matching subscription whose <code>selfEvents</code> name it; a bare <code>pull_request</code> there also takes the <code>labeled</code>, <code>closed</code> and <code>synchronize</code> deliveries the agent&#39;s own tools and pushes cause, so name the actions (<code>pull_request.opened</code>). A delivery the App&#39;s bot sent reaches only subscriptions whose <code>selfEvents</code> name its event. <code>github.to({ repo, number })</code> returns the address <code>&lt;owner&gt;/&lt;repo&gt;#&lt;number&gt;</code>.</p><div class="language-ts"><button title="Copy Code" class="copy"></button><span class="lang">ts</span><pre class="shiki chamvi vp-code" tabindex="0"><code><span class="line"><span style="color:#80858F;">/*</span></span>
<span class="line"><span style="color:#80858F;"> * Copyright (c) 2026.</span></span>
<span class="line"><span style="color:#80858F;"> * Author Peter Placzek (tada5hi)</span></span>
<span class="line"><span style="color:#80858F;"> * For the full copyright and license information,</span></span>
<span class="line"><span style="color:#80858F;"> * view the LICENSE file that was distributed with this source code.</span></span>
<span class="line"><span style="color:#80858F;"> */</span></span>
<span class="line"></span>
<span class="line"><span style="color:#8EA7FF;">import</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> { ChannelSubscription } </span><span style="color:#8EA7FF;">from</span><span style="color:#E7C58C;"> &#39;@chamvi/core&#39;</span><span style="color:#E3E5EA;">;</span></span>
<span class="line"></span>
<span class="line"><span style="color:#80858F;">/** The parts of a GitHub webhook body chamvi reads; the rest passes through. */</span></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> GithubPayload = {</span></span>
<span class="line"><span style="color:#E3E5EA;">    action?: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">    installation?: { id: number };</span></span>
<span class="line"><span style="color:#E3E5EA;">    repository?: {</span></span>
<span class="line"><span style="color:#E3E5EA;">        id?: number;</span></span>
<span class="line"><span style="color:#E3E5EA;">        full_name: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">        [key: string]: unknown</span></span>
<span class="line"><span style="color:#E3E5EA;">    };</span></span>
<span class="line"><span style="color:#E3E5EA;">    sender?: {</span></span>
<span class="line"><span style="color:#E3E5EA;">        login: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">        type: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">        [key: string]: unknown</span></span>
<span class="line"><span style="color:#E3E5EA;">    };</span></span>
<span class="line"><span style="color:#E3E5EA;">    issue?: { number: number; [key: string]: unknown };</span></span>
<span class="line"><span style="color:#E3E5EA;">    pull_request?: { number: number; [key: string]: unknown };</span></span>
<span class="line"><span style="color:#E3E5EA;">    [key: string]: unknown;</span></span>
<span class="line"><span style="color:#E3E5EA;">};</span></span>
<span class="line"></span>
<span class="line"><span style="color:#80858F;">/** The envelope payload of a run the GitHub channel started. */</span></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> GithubEvent = {</span></span>
<span class="line"><span style="color:#80858F;">    /** X-GitHub-Event, e.g. &#39;issues&#39;; not covered by the signature, so never a key on its own. */</span></span>
<span class="line"><span style="color:#E3E5EA;">    name: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">    action?: string;</span></span>
<span class="line"><span style="color:#80858F;">    /** X-GitHub-Delivery; not covered by the signature. */</span></span>
<span class="line"><span style="color:#E3E5EA;">    delivery: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">    installationId?: number;</span></span>
<span class="line"><span style="color:#80858F;">    /**</span></span>
<span class="line"><span style="color:#80858F;">     * The App that took the delivery, set when another App can replace it</span></span>
<span class="line"><span style="color:#80858F;">     * while the app runs (the connection of \`githubModule()\`): \`installationId\`</span></span>
<span class="line"><span style="color:#80858F;">     * means nothing to the next App, which then looks up its own.</span></span>
<span class="line"><span style="color:#80858F;">     */</span></span>
<span class="line"><span style="color:#E3E5EA;">    appId?: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">    payload: GithubPayload;</span></span>
<span class="line"><span style="color:#E3E5EA;">};</span></span>
<span class="line"></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> GithubSubscriptionOptions = {</span></span>
<span class="line"><span style="color:#80858F;">    /** Shared-store execution cap within the agent; omitted or false adds no cap. */</span></span>
<span class="line"><span style="color:#E3E5EA;">    concurrencyMaxRuns?: number | false;</span></span>
<span class="line"><span style="color:#80858F;">    /** Default \`github:&lt;events joined by &#39;,&#39;&gt;\`. */</span></span>
<span class="line"><span style="color:#E3E5EA;">    id?: string;</span></span>
<span class="line"><span style="color:#80858F;">    /** Runs after the event match; a delivery it refuses starts no run of this subscription. */</span></span>
<span class="line"><span style="color:#E3E5EA;">    filter?: (event: GithubEvent) </span><span style="color:#8EA7FF;">=&gt;</span><span style="color:#E3E5EA;"> boolean;</span></span>
<span class="line"><span style="color:#80858F;">    /**</span></span>
<span class="line"><span style="color:#80858F;">     * Default: the delivery id (applied by the channel). The signature does not</span></span>
<span class="line"><span style="color:#80858F;">     * cover that header, so a replayed body under a new id is a new run;</span></span>
<span class="line"><span style="color:#80858F;">     * derive the key from the content on an exposed endpoint.</span></span>
<span class="line"><span style="color:#80858F;">     */</span></span>
<span class="line"><span style="color:#E3E5EA;">    idempotencyKey?: (event: GithubEvent) </span><span style="color:#8EA7FF;">=&gt;</span><span style="color:#E3E5EA;"> string | undefined;</span></span>
<span class="line"><span style="color:#80858F;">    /**</span></span>
<span class="line"><span style="color:#80858F;">     * Default: \`&lt;full_name&gt;#&lt;issue|pull_request number&gt;\` (a check suite or</span></span>
<span class="line"><span style="color:#80858F;">     * check run: its one pull request of the repository), else \`&lt;full_name&gt;\`.</span></span>
<span class="line"><span style="color:#80858F;">     */</span></span>
<span class="line"><span style="color:#E3E5EA;">    concurrencyKey?: (event: GithubEvent) </span><span style="color:#8EA7FF;">=&gt;</span><span style="color:#E3E5EA;"> string | undefined;</span></span>
<span class="line"><span style="color:#80858F;">    /**</span></span>
<span class="line"><span style="color:#80858F;">     * Events (\`name\` or \`name.action\`) the App&#39;s own bot may start this</span></span>
<span class="line"><span style="color:#80858F;">     * subscription with, e.g. \`[&#39;pull_request.opened&#39;,</span></span>
<span class="line"><span style="color:#80858F;">     * &#39;pull_request.synchronize&#39;, &#39;check_suite.completed&#39;]\` for the pull</span></span>
<span class="line"><span style="color:#80858F;">     * requests the agent opens or pushes to. Every other delivery the bot</span></span>
<span class="line"><span style="color:#80858F;">     * sent dispatches nothing (the loop guard). A bare \`pull_request\` also</span></span>
<span class="line"><span style="color:#80858F;">     * takes the \`labeled\`, \`closed\`, ... the agent&#39;s own tools cause, so it</span></span>
<span class="line"><span style="color:#80858F;">     * starts again after each of its writes: name the actions. The agent&#39;s</span></span>
<span class="line"><span style="color:#80858F;">     * first subscription matching the event whose \`selfEvents\` name it is</span></span>
<span class="line"><span style="color:#80858F;">     * the one started.</span></span>
<span class="line"><span style="color:#80858F;">     * \`issue_comment\`, \`issues\` and \`pull_request_review_comment\` are</span></span>
<span class="line"><span style="color:#80858F;">     * refused (InvalidAgentDefinitionError): the bot&#39;s own comment would</span></span>
<span class="line"><span style="color:#80858F;">     * start the agent again.</span></span>
<span class="line"><span style="color:#80858F;">     */</span></span>
<span class="line"><span style="color:#E3E5EA;">    selfEvents?: </span><span style="color:#8EA7FF;">readonly</span><span style="color:#E3E5EA;"> string[];</span></span>
<span class="line"><span style="color:#E3E5EA;">};</span></span>
<span class="line"></span>
<span class="line"><span style="color:#80858F;">/** An issue or pull request, for \`github.to()\`. */</span></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> GithubTarget = {</span></span>
<span class="line"><span style="color:#80858F;">    /** \`owner/name\`. */</span></span>
<span class="line"><span style="color:#E3E5EA;">    repo: string;</span></span>
<span class="line"><span style="color:#80858F;">    /** The issue or pull request number. */</span></span>
<span class="line"><span style="color:#E3E5EA;">    number: number;</span></span>
<span class="line"><span style="color:#E3E5EA;">};</span></span>
<span class="line"></span>
<span class="line"><span style="color:#80858F;">/** Makes GitHub subscriptions and addresses for one channel name. */</span></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> GithubSubscriber = {</span></span>
<span class="line"><span style="color:#80858F;">    /**</span></span>
<span class="line"><span style="color:#80858F;">     * A subscription to deliveries of \`events\`: \`&#39;issues&#39;\` (every action) or</span></span>
<span class="line"><span style="color:#80858F;">     * \`&#39;issues.opened&#39;\`, one or several.</span></span>
<span class="line"><span style="color:#80858F;">     */</span></span>
<span class="line"><span style="color:#E3E5EA;">    on(events: string | </span><span style="color:#8EA7FF;">readonly</span><span style="color:#E3E5EA;"> string[], options?: GithubSubscriptionOptions): ChannelSubscription&lt;GithubEvent&gt;;</span></span>
<span class="line"><span style="color:#80858F;">    /** The address of an issue or pull request, \`&lt;owner&gt;/&lt;repo&gt;#&lt;number&gt;\`. */</span></span>
<span class="line"><span style="color:#E3E5EA;">    to(target: GithubTarget): string;</span></span>
<span class="line"><span style="color:#E3E5EA;">};</span></span></code></pre></div><h2 id="tools" tabindex="-1">Tools <a class="header-anchor" href="#tools" aria-label="Permalink to &quot;Tools&quot;">​</a></h2><div class="language-ts"><button title="Copy Code" class="copy"></button><span class="lang">ts</span><pre class="shiki chamvi vp-code" tabindex="0"><code><span class="line"><span style="color:#8EA7FF;">const</span><span style="color:#E3E5EA;"> DEFAULT_MERGE_METHOD: </span><span style="color:#E7C58C;">&#39;squash&#39;</span><span style="color:#E3E5EA;">;</span></span>
<span class="line"><span style="color:#8EA7FF;">const</span><span style="color:#E3E5EA;"> MERGE_METHODS: </span><span style="color:#8EA7FF;">readonly</span><span style="color:#E3E5EA;"> [</span><span style="color:#E7C58C;">&#39;merge&#39;</span><span style="color:#E3E5EA;">, </span><span style="color:#E7C58C;">&#39;squash&#39;</span><span style="color:#E3E5EA;">, </span><span style="color:#E7C58C;">&#39;rebase&#39;</span><span style="color:#E3E5EA;">];</span></span>
<span class="line"><span style="color:#8EA7FF;">const</span><span style="color:#E3E5EA;"> MERGE_STATES: </span><span style="color:#8EA7FF;">readonly</span><span style="color:#E3E5EA;"> [</span><span style="color:#E7C58C;">&#39;clean&#39;</span><span style="color:#E3E5EA;">, </span><span style="color:#E7C58C;">&#39;unstable&#39;</span><span style="color:#E3E5EA;">, </span><span style="color:#E7C58C;">&#39;has_hooks&#39;</span><span style="color:#E3E5EA;">];</span></span></code></pre></div><p><code>gh.readTools()</code> (<code>github_get_issue</code>, <code>github_search_issues</code>, <code>github_list_labels</code>, <code>github_get_pull_request</code>, <code>github_get_file</code>, <code>github_get_latest_release</code>, <code>github_list_releases</code>, <code>github_compare</code>, <code>github_list_repositories</code>, <code>github_list_issues</code>, <code>github_list_pull_requests</code>, <code>github_get_pull_request_checks</code>, <code>github_get_push_target</code>) and <code>gh.writeTools(options?)</code> (<code>github_add_labels</code>, <code>github_create_comment</code>, <code>github_close_issue</code>, <code>github_create_issue</code>, <code>github_create_pull_request</code>, <code>github_merge_pull_request</code>) return plain AI SDK <code>ToolSet</code>s. Each tool acts as the installation of the repository it names: the delivery&#39;s for a run of the GitHub channel on that repository, else <code>installationFor()</code>, else the delivery&#39;s or <code>installationId</code> (a public repository the App is not installed on stays readable); a delivery&#39;s installation counts only for the App that took it, not for one saved since; without any a <code>github_request</code> tool error. <code>github_merge_pull_request</code> refuses with <code>ToolDeniedError</code>, before the merge request, a closed pull request, a head that moved from <code>sha</code>, a draft, a mergeability not computed yet, a <code>mergeable_state</code> outside <code>MERGE_STATES</code> any required check that is not green or has not reported, required checks it cannot read (a 403 or 404 on the branch or its rules, <code>required.known</code> false), a head without any check yet and any check still running; a failing check that is not required does not stop it. The results are these shapes.</p><div class="language-ts"><button title="Copy Code" class="copy"></button><span class="lang">ts</span><pre class="shiki chamvi vp-code" tabindex="0"><code><span class="line"><span style="color:#80858F;">/*</span></span>
<span class="line"><span style="color:#80858F;"> * Copyright (c) 2026.</span></span>
<span class="line"><span style="color:#80858F;"> * Author Peter Placzek (tada5hi)</span></span>
<span class="line"><span style="color:#80858F;"> * For the full copyright and license information,</span></span>
<span class="line"><span style="color:#80858F;"> * view the LICENSE file that was distributed with this source code.</span></span>
<span class="line"><span style="color:#80858F;"> */</span></span>
<span class="line"></span>
<span class="line"><span style="color:#8EA7FF;">import</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> { GithubMergeMethod } </span><span style="color:#8EA7FF;">from</span><span style="color:#E7C58C;"> &#39;../app/types.ts&#39;</span><span style="color:#E3E5EA;">;</span></span>
<span class="line"></span>
<span class="line"><span style="color:#80858F;">/** The input of a tool on a repository. */</span></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> RepoInput = { repo: string };</span></span>
<span class="line"></span>
<span class="line"><span style="color:#80858F;">/** \`github_propose_change\`: replacement content for one allowlisted file. */</span></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> GithubProposeChangeInput = RepoInput &amp; {</span></span>
<span class="line"><span style="color:#E3E5EA;">    path: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">    content: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">    reason: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">};</span></span>
<span class="line"></span>
<span class="line"><span style="color:#80858F;">/** The input of a tool on an issue or pull request. */</span></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> NumberInput = RepoInput &amp; { number: number };</span></span>
<span class="line"></span>
<span class="line"><span style="color:#80858F;">/** A parsed repository (\`parseRepo\`), the target an installation is resolved for. */</span></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> RepoTarget = { owner: string; repo: string };</span></span>
<span class="line"></span>
<span class="line"><span style="color:#80858F;">/** \`github_get_issue\`. */</span></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> GithubIssue = {</span></span>
<span class="line"><span style="color:#E3E5EA;">    number: number;</span></span>
<span class="line"><span style="color:#E3E5EA;">    title: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">    body: string | null;</span></span>
<span class="line"><span style="color:#E3E5EA;">    state: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">    labels: string[];</span></span>
<span class="line"><span style="color:#E3E5EA;">    author: string | null;</span></span>
<span class="line"><span style="color:#E3E5EA;">    url: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">    createdAt: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">    comments: number;</span></span>
<span class="line"><span style="color:#E3E5EA;">    isPullRequest: boolean;</span></span>
<span class="line"><span style="color:#E3E5EA;">};</span></span>
<span class="line"></span>
<span class="line"><span style="color:#80858F;">/** \`github_search_issues\`. */</span></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> GithubIssueSearch = {</span></span>
<span class="line"><span style="color:#E3E5EA;">    total: number;</span></span>
<span class="line"><span style="color:#E3E5EA;">    items: Array&lt;{</span></span>
<span class="line"><span style="color:#E3E5EA;">        repo: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">        number: number;</span></span>
<span class="line"><span style="color:#E3E5EA;">        title: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">        state: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">        url: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">    }&gt;;</span></span>
<span class="line"><span style="color:#E3E5EA;">};</span></span>
<span class="line"></span>
<span class="line"><span style="color:#80858F;">/** One entry of \`github_list_labels\`. */</span></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> GithubLabel = {</span></span>
<span class="line"><span style="color:#E3E5EA;">    name: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">    description: string | null;</span></span>
<span class="line"><span style="color:#E3E5EA;">};</span></span>
<span class="line"></span>
<span class="line"><span style="color:#80858F;">/** \`github_get_pull_request\`; \`base\` and \`head\` are branch names. */</span></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> GithubPullRequest = {</span></span>
<span class="line"><span style="color:#E3E5EA;">    number: number;</span></span>
<span class="line"><span style="color:#E3E5EA;">    title: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">    body: string | null;</span></span>
<span class="line"><span style="color:#E3E5EA;">    state: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">    draft: boolean;</span></span>
<span class="line"><span style="color:#E3E5EA;">    merged: boolean;</span></span>
<span class="line"><span style="color:#E3E5EA;">    base: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">    head: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">    author: string | null;</span></span>
<span class="line"><span style="color:#E3E5EA;">    url: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">    changedFiles: number;</span></span>
<span class="line"><span style="color:#E3E5EA;">    headSha: string;</span></span>
<span class="line"><span style="color:#80858F;">    /** \`owner/name\` of the head repository; null when the fork was deleted. */</span></span>
<span class="line"><span style="color:#E3E5EA;">    headRepo: string | null;</span></span>
<span class="line"><span style="color:#80858F;">    /** The head lives in another repository than the base (or was deleted). */</span></span>
<span class="line"><span style="color:#E3E5EA;">    fork: boolean;</span></span>
<span class="line"><span style="color:#80858F;">    /** The author&#39;s account type, e.g. \`Bot\` or \`User\`. */</span></span>
<span class="line"><span style="color:#E3E5EA;">    authorType: string | null;</span></span>
<span class="line"><span style="color:#E3E5EA;">    labels: string[];</span></span>
<span class="line"><span style="color:#80858F;">    /** null while GitHub is still computing it. */</span></span>
<span class="line"><span style="color:#E3E5EA;">    mergeable: boolean | null;</span></span>
<span class="line"><span style="color:#80858F;">    /** GitHub&#39;s \`mergeable_state\` (\`clean\`, \`unstable\`, \`dirty\`, \`blocked\`, \`behind\`, \`draft\`, \`has_hooks\`, \`unknown\`). */</span></span>
<span class="line"><span style="color:#E3E5EA;">    mergeableState: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">    maintainerCanModify: boolean;</span></span>
<span class="line"><span style="color:#E3E5EA;">    mergeCommitSha: string | null;</span></span>
<span class="line"><span style="color:#E3E5EA;">};</span></span>
<span class="line"></span>
<span class="line"><span style="color:#80858F;">/** \`github_get_file\` for a file: UTF-8 text, cut at FILE_MAX_CHARS characters. */</span></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> GithubFile = {</span></span>
<span class="line"><span style="color:#E3E5EA;">    path: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">    size: number;</span></span>
<span class="line"><span style="color:#E3E5EA;">    content: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">    truncated: boolean;</span></span>
<span class="line"><span style="color:#E3E5EA;">};</span></span>
<span class="line"></span>
<span class="line"><span style="color:#80858F;">/** \`github_get_file\` for a directory. */</span></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> GithubDirectory = {</span></span>
<span class="line"><span style="color:#E3E5EA;">    path: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">    entries: Array&lt;{</span></span>
<span class="line"><span style="color:#E3E5EA;">        name: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">        type: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">        path: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">    }&gt;;</span></span>
<span class="line"><span style="color:#E3E5EA;">};</span></span>
<span class="line"></span>
<span class="line"><span style="color:#80858F;">/** \`github_get_latest_release\`; \`{ none: true }\` when the repository has no release. */</span></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> GithubRelease = {</span></span>
<span class="line"><span style="color:#E3E5EA;">    tag: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">    name: string | null;</span></span>
<span class="line"><span style="color:#E3E5EA;">    publishedAt: string | null;</span></span>
<span class="line"><span style="color:#E3E5EA;">    url: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">    body: string | null;</span></span>
<span class="line"><span style="color:#E3E5EA;">} | { none: true };</span></span>
<span class="line"></span>
<span class="line"><span style="color:#80858F;">/** One release of \`github_list_releases\`. */</span></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> GithubReleaseNote = {</span></span>
<span class="line"><span style="color:#E3E5EA;">    tag: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">    name: string | null;</span></span>
<span class="line"><span style="color:#E3E5EA;">    publishedAt: string | null;</span></span>
<span class="line"><span style="color:#E3E5EA;">    url: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">    prerelease: boolean;</span></span>
<span class="line"><span style="color:#80858F;">    /** Cut at RELEASE_BODY_MAX_CHARS characters. */</span></span>
<span class="line"><span style="color:#E3E5EA;">    body: string | null;</span></span>
<span class="line"><span style="color:#E3E5EA;">    bodyTruncated: boolean;</span></span>
<span class="line"><span style="color:#E3E5EA;">};</span></span>
<span class="line"></span>
<span class="line"><span style="color:#80858F;">/** \`github_list_releases\`: oldest first; \`truncated\` when more matched than RELEASES_MAX or the pages read did not reach \`from\`. */</span></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> GithubReleaseList = {</span></span>
<span class="line"><span style="color:#E3E5EA;">    releases: GithubReleaseNote[];</span></span>
<span class="line"><span style="color:#E3E5EA;">    truncated: boolean;</span></span>
<span class="line"><span style="color:#80858F;">    /** The scan stopped before the last page (not exhaustive) with nothing in range: a later page may hold a release. */</span></span>
<span class="line"><span style="color:#E3E5EA;">    incomplete: boolean;</span></span>
<span class="line"><span style="color:#E3E5EA;">};</span></span>
<span class="line"></span>
<span class="line"><span style="color:#80858F;">/** \`github_compare\`: commits oldest first, both lists capped. */</span></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> GithubComparison = {</span></span>
<span class="line"><span style="color:#E3E5EA;">    status: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">    aheadBy: number;</span></span>
<span class="line"><span style="color:#E3E5EA;">    behindBy: number;</span></span>
<span class="line"><span style="color:#E3E5EA;">    totalCommits: number;</span></span>
<span class="line"><span style="color:#E3E5EA;">    url: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">    commits: Array&lt;{</span></span>
<span class="line"><span style="color:#E3E5EA;">        sha: string;</span></span>
<span class="line"><span style="color:#80858F;">        /** The first line, cut at 300 characters. */</span></span>
<span class="line"><span style="color:#E3E5EA;">        message: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">        author: string | null;</span></span>
<span class="line"><span style="color:#E3E5EA;">        date: string | null;</span></span>
<span class="line"><span style="color:#E3E5EA;">    }&gt;;</span></span>
<span class="line"><span style="color:#E3E5EA;">    files: Array&lt;{</span></span>
<span class="line"><span style="color:#E3E5EA;">        path: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">        status: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">        additions: number;</span></span>
<span class="line"><span style="color:#E3E5EA;">        deletions: number;</span></span>
<span class="line"><span style="color:#E3E5EA;">    }&gt;;</span></span>
<span class="line"><span style="color:#80858F;">    /** True when commits were cut or the files reached GitHub&#39;s cap of 300 (more may exist). */</span></span>
<span class="line"><span style="color:#E3E5EA;">    truncated: boolean;</span></span>
<span class="line"><span style="color:#E3E5EA;">};</span></span>
<span class="line"></span>
<span class="line"><span style="color:#80858F;">/** \`github_create_comment\`: the posted (or found) comment. */</span></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> GithubComment = {</span></span>
<span class="line"><span style="color:#E3E5EA;">    id: number;</span></span>
<span class="line"><span style="color:#E3E5EA;">    url: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">};</span></span>
<span class="line"></span>
<span class="line"><span style="color:#80858F;">/** \`github_add_labels\`: every label the issue carries afterwards. */</span></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> GithubIssueLabels = {</span></span>
<span class="line"><span style="color:#E3E5EA;">    labels: string[];</span></span>
<span class="line"><span style="color:#E3E5EA;">};</span></span>
<span class="line"></span>
<span class="line"><span style="color:#80858F;">/** \`github_close_issue\`. */</span></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> GithubClosedIssue = {</span></span>
<span class="line"><span style="color:#E3E5EA;">    number: number;</span></span>
<span class="line"><span style="color:#E3E5EA;">    state: </span><span style="color:#E7C58C;">&#39;closed&#39;</span><span style="color:#E3E5EA;">;</span></span>
<span class="line"><span style="color:#E3E5EA;">    stateReason: string | null;</span></span>
<span class="line"><span style="color:#E3E5EA;">};</span></span>
<span class="line"></span>
<span class="line"><span style="color:#80858F;">/** One repository of \`github_list_repositories\`: \`repo\` is \`owner/name\`, \`account\` the installation&#39;s account. */</span></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> GithubRepository = {</span></span>
<span class="line"><span style="color:#E3E5EA;">    repo: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">    installationId: number;</span></span>
<span class="line"><span style="color:#E3E5EA;">    account: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">    private: boolean;</span></span>
<span class="line"><span style="color:#E3E5EA;">    archived: boolean;</span></span>
<span class="line"><span style="color:#E3E5EA;">    fork: boolean;</span></span>
<span class="line"><span style="color:#E3E5EA;">    defaultBranch: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">    url: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">};</span></span>
<span class="line"></span>
<span class="line"><span style="color:#80858F;">/** \`github_list_repositories\`, sorted by \`repo\`; \`truncated\` when REPOSITORIES_MAX cut it. */</span></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> GithubRepositoryList = {</span></span>
<span class="line"><span style="color:#E3E5EA;">    repositories: GithubRepository[];</span></span>
<span class="line"><span style="color:#E3E5EA;">    truncated: boolean;</span></span>
<span class="line"><span style="color:#E3E5EA;">};</span></span>
<span class="line"></span>
<span class="line"><span style="color:#80858F;">/** One open issue of \`github_list_issues\`. */</span></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> GithubIssueSummary = {</span></span>
<span class="line"><span style="color:#E3E5EA;">    number: number;</span></span>
<span class="line"><span style="color:#E3E5EA;">    title: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">    author: string | null;</span></span>
<span class="line"><span style="color:#E3E5EA;">    labels: string[];</span></span>
<span class="line"><span style="color:#E3E5EA;">    comments: number;</span></span>
<span class="line"><span style="color:#E3E5EA;">    createdAt: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">    updatedAt: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">    url: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">};</span></span>
<span class="line"></span>
<span class="line"><span style="color:#80858F;">/** \`github_list_issues\`, newest updated first; \`truncated\` when more remained. */</span></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> GithubIssueList = {</span></span>
<span class="line"><span style="color:#E3E5EA;">    issues: GithubIssueSummary[];</span></span>
<span class="line"><span style="color:#E3E5EA;">    truncated: boolean;</span></span>
<span class="line"><span style="color:#E3E5EA;">};</span></span>
<span class="line"></span>
<span class="line"><span style="color:#80858F;">/** One open pull request of \`github_list_pull_requests\`. */</span></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> GithubPullRequestSummary = {</span></span>
<span class="line"><span style="color:#E3E5EA;">    number: number;</span></span>
<span class="line"><span style="color:#E3E5EA;">    title: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">    author: string | null;</span></span>
<span class="line"><span style="color:#E3E5EA;">    authorType: string | null;</span></span>
<span class="line"><span style="color:#E3E5EA;">    draft: boolean;</span></span>
<span class="line"><span style="color:#E3E5EA;">    base: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">    head: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">    headSha: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">    headRepo: string | null;</span></span>
<span class="line"><span style="color:#E3E5EA;">    fork: boolean;</span></span>
<span class="line"><span style="color:#E3E5EA;">    labels: string[];</span></span>
<span class="line"><span style="color:#E3E5EA;">    createdAt: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">    updatedAt: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">    url: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">};</span></span>
<span class="line"></span>
<span class="line"><span style="color:#80858F;">/** \`github_list_pull_requests\`; \`truncated\` when more remained. */</span></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> GithubPullRequestList = {</span></span>
<span class="line"><span style="color:#E3E5EA;">    pullRequests: GithubPullRequestSummary[];</span></span>
<span class="line"><span style="color:#E3E5EA;">    truncated: boolean;</span></span>
<span class="line"><span style="color:#E3E5EA;">};</span></span>
<span class="line"></span>
<span class="line"><span style="color:#80858F;">/** \`github_get_push_target\`: whether the App can push fix commits onto a pull request&#39;s branch. */</span></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> GithubPushTarget = {</span></span>
<span class="line"><span style="color:#E3E5EA;">    number: number;</span></span>
<span class="line"><span style="color:#E3E5EA;">    headRepo: string | null;</span></span>
<span class="line"><span style="color:#E3E5EA;">    headBranch: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">    headSha: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">    fork: boolean;</span></span>
<span class="line"><span style="color:#80858F;">    /** The App&#39;s installation on the head repository, null when not installed. */</span></span>
<span class="line"><span style="color:#E3E5EA;">    installationId: number | null;</span></span>
<span class="line"><span style="color:#E3E5EA;">    contents: </span><span style="color:#E7C58C;">&#39;read&#39;</span><span style="color:#E3E5EA;"> | </span><span style="color:#E7C58C;">&#39;write&#39;</span><span style="color:#E3E5EA;"> | null;</span></span>
<span class="line"><span style="color:#E3E5EA;">    workflows: </span><span style="color:#E7C58C;">&#39;read&#39;</span><span style="color:#E3E5EA;"> | </span><span style="color:#E7C58C;">&#39;write&#39;</span><span style="color:#E3E5EA;"> | null;</span></span>
<span class="line"><span style="color:#E3E5EA;">    maintainerCanModify: boolean;</span></span>
<span class="line"><span style="color:#80858F;">    /** headRepo set, installed, contents write. A fork the App is not installed on is never pushable (App tokens cannot use maintainer edits). */</span></span>
<span class="line"><span style="color:#E3E5EA;">    canPush: boolean;</span></span>
<span class="line"><span style="color:#80858F;">    /** Why \`canPush\` is false, else null. */</span></span>
<span class="line"><span style="color:#E3E5EA;">    reason: string | null;</span></span>
<span class="line"><span style="color:#E3E5EA;">};</span></span>
<span class="line"></span>
<span class="line"><span style="color:#80858F;">/** How a check reads: green, red, or not finished. */</span></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> GithubCheckOutcome = </span><span style="color:#E7C58C;">&#39;success&#39;</span><span style="color:#E3E5EA;"> | </span><span style="color:#E7C58C;">&#39;failure&#39;</span><span style="color:#E3E5EA;"> | </span><span style="color:#E7C58C;">&#39;pending&#39;</span><span style="color:#E3E5EA;">;</span></span>
<span class="line"></span>
<span class="line"><span style="color:#80858F;">/** One check run or commit status of a pull request&#39;s head. */</span></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> GithubCheck = {</span></span>
<span class="line"><span style="color:#E3E5EA;">    name: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">    kind: </span><span style="color:#E7C58C;">&#39;check_run&#39;</span><span style="color:#E3E5EA;"> | </span><span style="color:#E7C58C;">&#39;status&#39;</span><span style="color:#E3E5EA;">;</span></span>
<span class="line"><span style="color:#80858F;">    /** check run: queued | in_progress | completed | waiting | requested | pending; status: its state. */</span></span>
<span class="line"><span style="color:#E3E5EA;">    status: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">    conclusion: string | null;</span></span>
<span class="line"><span style="color:#E3E5EA;">    outcome: GithubCheckOutcome;</span></span>
<span class="line"><span style="color:#E3E5EA;">    required: boolean;</span></span>
<span class="line"><span style="color:#E3E5EA;">    url: string | null;</span></span>
<span class="line"><span style="color:#E3E5EA;">};</span></span>
<span class="line"></span>
<span class="line"><span style="color:#80858F;">/** \`none\` while no check reported at all (a push seconds ago): never read as green. */</span></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> GithubChecksState = </span><span style="color:#E7C58C;">&#39;success&#39;</span><span style="color:#E3E5EA;"> | </span><span style="color:#E7C58C;">&#39;failure&#39;</span><span style="color:#E3E5EA;"> | </span><span style="color:#E7C58C;">&#39;pending&#39;</span><span style="color:#E3E5EA;"> | </span><span style="color:#E7C58C;">&#39;none&#39;</span><span style="color:#E3E5EA;">;</span></span>
<span class="line"></span>
<span class="line"><span style="color:#80858F;">/** \`github_get_pull_request_checks\`. */</span></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> GithubPullRequestChecks = {</span></span>
<span class="line"><span style="color:#E3E5EA;">    number: number;</span></span>
<span class="line"><span style="color:#E3E5EA;">    headSha: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">    base: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">    state: GithubChecksState;</span></span>
<span class="line"><span style="color:#E3E5EA;">    pending: number;</span></span>
<span class="line"><span style="color:#E3E5EA;">    failing: number;</span></span>
<span class="line"><span style="color:#E3E5EA;">    checks: GithubCheck[];</span></span>
<span class="line"><span style="color:#E3E5EA;">    required: {</span></span>
<span class="line"><span style="color:#80858F;">        /** false when branch protection or the rulesets could not be read (403, 404): required checks may exist that are not listed. */</span></span>
<span class="line"><span style="color:#E3E5EA;">        known: boolean;</span></span>
<span class="line"><span style="color:#E3E5EA;">        contexts: string[];</span></span>
<span class="line"><span style="color:#80858F;">        /** Required contexts with no report yet; counted as pending. */</span></span>
<span class="line"><span style="color:#E3E5EA;">        missing: string[];</span></span>
<span class="line"><span style="color:#E3E5EA;">    };</span></span>
<span class="line"><span style="color:#E3E5EA;">    truncated: boolean;</span></span>
<span class="line"><span style="color:#E3E5EA;">};</span></span>
<span class="line"></span>
<span class="line"><span style="color:#80858F;">/** \`github_create_issue\`. */</span></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> GithubCreatedIssue = {</span></span>
<span class="line"><span style="color:#E3E5EA;">    number: number;</span></span>
<span class="line"><span style="color:#E3E5EA;">    url: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">};</span></span>
<span class="line"></span>
<span class="line"><span style="color:#80858F;">/** \`github_create_pull_request\`; \`head\` as \`owner:branch\`. */</span></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> GithubCreatedPullRequest = {</span></span>
<span class="line"><span style="color:#E3E5EA;">    number: number;</span></span>
<span class="line"><span style="color:#E3E5EA;">    url: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">    base: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">    head: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">};</span></span>
<span class="line"></span>
<span class="line"><span style="color:#80858F;">/** \`github_merge_pull_request\`: \`sha\` is the merge commit. */</span></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> GithubMergeResult = {</span></span>
<span class="line"><span style="color:#E3E5EA;">    number: number;</span></span>
<span class="line"><span style="color:#E3E5EA;">    sha: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">    method: GithubMergeMethod;</span></span>
<span class="line"><span style="color:#80858F;">    /** It was merged at the given head before this call (a redone step). */</span></span>
<span class="line"><span style="color:#E3E5EA;">    alreadyMerged: boolean;</span></span>
<span class="line"><span style="color:#E3E5EA;">};</span></span></code></pre></div><h2 id="opt-in-file-proposals" tabindex="-1">Opt-in file proposals <a class="header-anchor" href="#opt-in-file-proposals" aria-label="Permalink to &quot;Opt-in file proposals&quot;">​</a></h2><p><code>createGithubApp({ ..., proposals: { repos: { &#39;acme/agents&#39;: { paths: [&#39;agents/**&#39;, &#39;skills/**&#39;] } } } })</code> enables <code>github_propose_change</code> in <code>app.writeTools()</code>. Without <code>proposals</code>, <code>app.writeTools()</code> does not include it. <code>GithubAppOptions.proposals</code> uses <code>GithubProposalsOptions</code>; configuration is validated and copied at app construction. The model&#39;s <code>reason</code> becomes the description of the pull request; an invisible joiner in each mention and closing keyword (<code>Closes #1</code>) keeps it from notifying anyone or closing an issue.</p><p>The input is <code>GithubProposeChangeInput</code>: <code>{ repo, path, content, reason }</code>. It returns <code>{ number, url, base, head }</code> after creating or updating one stable branch and open PR for the agent/path, based on the repository&#39;s default branch. Every repository/path must match the configured allowlist; unsafe/ambiguous paths, <code>.github/**</code>, <code>.husky/**</code>, <code>CODEOWNERS</code> and <code>.gitmodules</code> (in any folder) and paths holding Unicode format characters (category Cf, e.g. bidi overrides and zero-width characters, which would also reach the PR title) are always refused before GitHub requests, also as allowlist globs. There is no general file-write tool, automatic merge or local config hot reload. Review and merge through the existing PR flow; normal folder reload picks up merged configuration.</p><p>This is an outbound effect tool, subject to <a href="/guide/tools#untrusted-content-and-outbound-tools">untrusted-run approval</a>. The initial branch is <code>chamvi/&lt;agent&gt;/&lt;path-slug&gt;-&lt;path-hash&gt;</code>, and the effect key <code>&lt;runId&gt;:propose:&lt;repo&gt;:&lt;path&gt;:&lt;sha256 of content&gt;:&lt;model step&gt;</code> permits one proposal per run, path, content and model step: a corrected content for the same path in one run (approved again by the outbound gate) is applied as a new commit, never answered with the first proposal&#39;s record. Proposal PRs are found per branch (<code>head=&lt;owner&gt;:&lt;branch&gt;</code>, one request per generation), so a repository&#39;s total PR count does not matter. Later runs reuse its open PR. After closure or merge, new proposals use a fresh <code>-g-&lt;previous-pr-number&gt;</code> branch from the current default branch. Content already matching that base produces a no-change validation error, not an empty PR. Paginated commit ancestry reconciles lost effects without reverting newer content, including closed/merged PRs whose branches were deleted. Preserve proposal commits and PR ownership markers for recovery.</p><p>Pinned Git-tree reads reject symlinks, submodules and non-directory parents; regular-file executable mode is preserved. Diffs use observed base/head SHAs, include rename sources, and reject missing/truncated data and the 300-file comparison cap. Commits have the observed head as their sole parent and refs advance without force. Proposal-branch movement detected before or after PR publication fails closed, but can leave an already published PR to review. Base movement is checked before publication only, so a busy default branch never reports an applied proposal as failed.</p><p><strong>Exclusive tool ownership of proposal branches is required.</strong> Serialize runs for the same agent/repository/path; external writes, force resets and deletion of active branches are unsupported. Checks cover an observed head, not an immutable branch. Ref updates and PR publication are not atomic, and no check guarantees future PR contents after its final observation. Review the current head before merging. GitHub App permissions must allow contents and pull-request writes. See the <a href="https://github.com/chamvi/chamvi/blob/master/packages/github/README.md#tools" target="_blank" rel="noreferrer">package README&#39;s tools section</a> for details.</p><p>Proposal reconciliation scans each historical PR independently and returns immediately on a matching run marker. A missing marker at GitHub&#39;s 250-commit PR cap fails closed. New updates stop at 249 commits: close or merge the proposal to allow a fresh generation. Already-capped historical PRs may require manual recovery. Unpublished branches are checked back to the pinned comparison&#39;s merge base, so independent base advancement does not invalidate proposal ownership.</p><h2 id="content-trust" tabindex="-1">Content trust <a class="header-anchor" href="#content-trust" aria-label="Permalink to &quot;Content trust&quot;">​</a></h2><p>The GitHub channel opts into untrusted ingress, and GitHub reads return untrusted content. Creating issues, pull requests and file proposals, merging, and commenting on another issue/PR are outbound. A comment on the source issue/PR is exempt. Adding only labels that already exist in the target repository is also exempt; introducing a new label name, or failing to resolve the repository&#39;s label vocabulary, remains outbound. Closing an issue is not classified outbound. Adding labels still taints the run: GitHub returns all labels on the issue, including externally controlled existing names. These destination/finite-label exemptions do not sanitize message content or replace authorization. See <a href="/guide/tools#untrusted-content-and-outbound-tools">Tools</a> and <a href="/guide/approvals#automatic-outbound-gates">Approvals</a>.</p><h2 id="git-credentials" tabindex="-1">Git credentials <a class="header-anchor" href="#git-credentials" aria-label="Permalink to &quot;Git credentials&quot;">​</a></h2><div class="language-ts"><button title="Copy Code" class="copy"></button><span class="lang">ts</span><pre class="shiki chamvi vp-code" tabindex="0"><code><span class="line"><span style="color:#8EA7FF;">function</span><span style="color:#E3E5EA;"> githubAppCredentials(app: IGithubApp, options?: GithubAppCredentialsOptions): IGithubGitCredentials;</span></span>
<span class="line"></span>
<span class="line"><span style="color:#8EA7FF;">const</span><span style="color:#E3E5EA;"> DEFAULT_GITHUB_GIT_HOST: </span><span style="color:#E7C58C;">&#39;github.com&#39;</span><span style="color:#E3E5EA;">;</span></span>
<span class="line"><span style="color:#8EA7FF;">const</span><span style="color:#E3E5EA;"> GITHUB_TOKEN_USERNAME: </span><span style="color:#E7C58C;">&#39;x-access-token&#39;</span><span style="color:#E3E5EA;">;</span></span></code></pre></div><p>The workspace manager&#39;s <code>credentials</code> source for the App (typed structurally against <code>@chamvi/sandbox</code>&#39;s <code>IGitCredentials</code>, which this package does not depend on): for a request of its <code>host</code> (default <code>github.com</code>) and an <code>owner/name</code> path it answers <code>app.repositoryToken()</code> as <code>x-access-token</code>, with <code>contents: read</code> for read and <code>contents: write</code> plus <code>options.permissions</code> for write; nothing for another host, the host itself or a repository the App is not installed on, so the next source (or an anonymous call) follows. Throws <code>InvalidAgentDefinitionError</code> for an app without <code>repositoryToken</code>, permissions that are not <code>read</code> or <code>write</code> and a host that is no host name. <code>app.repositoryToken({ owner, repo }, { permissions })</code> finds the installation (<code>GET /repos/{owner}/{repo}/installation</code>, a 404 answers <code>undefined</code>) and exchanges a token with <code>repositories: [repo]</code>, cached per installation, repository and permissions until 5 minutes before it expires (one exchange for concurrent callers, failures not cached); <code>app.botIdentity()</code> is <code>{ name: &#39;&lt;slug&gt;[bot]&#39;, email: &#39;&lt;user id&gt;+&lt;slug&gt;[bot]@users.noreply.github.com&#39; }</code> (one public <code>GET /users/&lt;login&gt;</code>), for the manager&#39;s <code>author</code>.</p><div class="language-ts"><button title="Copy Code" class="copy"></button><span class="lang">ts</span><pre class="shiki chamvi vp-code" tabindex="0"><code><span class="line"><span style="color:#80858F;">/*</span></span>
<span class="line"><span style="color:#80858F;"> * Copyright (c) 2026.</span></span>
<span class="line"><span style="color:#80858F;"> * Author Peter Placzek (tada5hi)</span></span>
<span class="line"><span style="color:#80858F;"> * For the full copyright and license information,</span></span>
<span class="line"><span style="color:#80858F;"> * view the LICENSE file that was distributed with this source code.</span></span>
<span class="line"><span style="color:#80858F;"> */</span></span>
<span class="line"></span>
<span class="line"><span style="color:#8EA7FF;">import</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> { GithubPermissions } </span><span style="color:#8EA7FF;">from</span><span style="color:#E7C58C;"> &#39;../app/types.ts&#39;</span><span style="color:#E3E5EA;">;</span></span>
<span class="line"></span>
<span class="line"><span style="color:#80858F;">/**</span></span>
<span class="line"><span style="color:#80858F;"> * What a git credential source is asked (structurally the</span></span>
<span class="line"><span style="color:#80858F;"> * \`GitCredentialRequest\` of \`@chamvi/sandbox\`, which this package does not</span></span>
<span class="line"><span style="color:#80858F;"> * depend on).</span></span>
<span class="line"><span style="color:#80858F;"> */</span></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> GithubGitCredentialRequest = {</span></span>
<span class="line"><span style="color:#E3E5EA;">    url: string;</span></span>
<span class="line"><span style="color:#80858F;">    /** Lower case, with the port when the URL names one. */</span></span>
<span class="line"><span style="color:#E3E5EA;">    host: string;</span></span>
<span class="line"><span style="color:#80858F;">    /** \`owner/name\`; empty for the host itself. */</span></span>
<span class="line"><span style="color:#E3E5EA;">    path: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">    access: </span><span style="color:#E7C58C;">&#39;read&#39;</span><span style="color:#E3E5EA;"> | </span><span style="color:#E7C58C;">&#39;write&#39;</span><span style="color:#E3E5EA;">;</span></span>
<span class="line"><span style="color:#E3E5EA;">    runId: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">    signal?: AbortSignal;</span></span>
<span class="line"><span style="color:#E3E5EA;">};</span></span>
<span class="line"></span>
<span class="line"><span style="color:#80858F;">/** Structurally \`@chamvi/sandbox\`&#39;s \`GitCredential\`. */</span></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> GithubGitCredential = {</span></span>
<span class="line"><span style="color:#E3E5EA;">    username: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">    password: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">    expiresAt?: Date;</span></span>
<span class="line"><span style="color:#E3E5EA;">};</span></span>
<span class="line"></span>
<span class="line"><span style="color:#80858F;">/** Structurally \`@chamvi/sandbox\`&#39;s \`IGitCredentials\`: pass it as the workspace manager&#39;s \`credentials\`. */</span></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> interface</span><span style="color:#E3E5EA;"> IGithubGitCredentials {</span></span>
<span class="line"><span style="color:#E3E5EA;">    get(input: GithubGitCredentialRequest): Promise&lt;GithubGitCredential | undefined&gt;;</span></span>
<span class="line"><span style="color:#E3E5EA;">}</span></span>
<span class="line"></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> GithubAppCredentialsOptions = {</span></span>
<span class="line"><span style="color:#80858F;">    /**</span></span>
<span class="line"><span style="color:#80858F;">     * Added to write tokens (\`contents: write\` always), e.g.</span></span>
<span class="line"><span style="color:#80858F;">     * \`{ workflows: &#39;write&#39; }\` to push changes under \`.github/workflows\`.</span></span>
<span class="line"><span style="color:#80858F;">     */</span></span>
<span class="line"><span style="color:#E3E5EA;">    permissions?: GithubPermissions;</span></span>
<span class="line"><span style="color:#80858F;">    /** The git host the App serves; default \`github.com\` (a GitHub Enterprise Server host otherwise). */</span></span>
<span class="line"><span style="color:#E3E5EA;">    host?: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">};</span></span></code></pre></div><h2 id="context" tabindex="-1">Context <a class="header-anchor" href="#context" aria-label="Permalink to &quot;Context&quot;">​</a></h2><div class="language-ts"><button title="Copy Code" class="copy"></button><span class="lang">ts</span><pre class="shiki chamvi vp-code" tabindex="0"><code><span class="line"><span style="color:#8EA7FF;">function</span><span style="color:#E3E5EA;"> provideGithubContext(provider: IContextProvider, app: IGithubApp): void; </span><span style="color:#80858F;">// engine.provide under the key &#39;github&#39;</span></span>
<span class="line"><span style="color:#8EA7FF;">function</span><span style="color:#E3E5EA;"> injectGithubContext(ctx: ToolContext): IGithubApp;                    </span><span style="color:#80858F;">// else ContextNotProvidedError</span></span></code></pre></div><p>With a hand-built engine call <code>provideGithubContext(engine, gh)</code> after <code>new Engine()</code>: one App for every agent. The <code>githubModule()</code> instances instead provide a per-agent resolver once per engine, and <code>injectGithubContext(ctx)</code> picks the App by the run&#39;s agent. Inject in a tools factory (<code>tools: (ctx) =&gt; injectGithubContext(ctx).readTools()</code>), in a tool&#39;s <code>execute</code> or in an effect hook; see <a href="/guide/tools#context-shared-instances-for-tools">Context</a>. One provide per engine: a second one throws <code>InvalidAgentDefinitionError</code>.</p><h2 id="module" tabindex="-1">Module <a class="header-anchor" href="#module" aria-label="Permalink to &quot;Module&quot;">​</a></h2><div class="language-ts"><button title="Copy Code" class="copy"></button><span class="lang">ts</span><pre class="shiki chamvi vp-code" tabindex="0"><code><span class="line"><span style="color:#80858F;">// @chamvi/github/module, needs @chamvi/app</span></span>
<span class="line"><span style="color:#8EA7FF;">function</span><span style="color:#E3E5EA;"> githubModule(options?: GithubModuleOptions): GithubModule; </span><span style="color:#80858F;">// id \`chamvi:github:&lt;name&gt;\` (default name \`github\`), .app: IGithubApp</span></span></code></pre></div><p>Reads <code>GITHUB_APP_ID</code>, <code>GITHUB_APP_PRIVATE_KEY</code>, <code>GITHUB_WEBHOOK_SECRET</code> (comma-separated), <code>GITHUB_INSTALLATION_ID</code>, <code>GITHUB_APP_SLUG</code> and <code>GITHUB_API_URL</code> (<code>GITHUB_&lt;NAME&gt;_*</code> for a module with <code>name</code>) from <code>options.env ?? process.env</code>, then the connection store in <code>setup</code>, unless <code>options.app</code> is given; explicit options win. A partial env fails at startup naming the missing variable, nothing set starts idle (tools report not configured, webhooks answer 503). A change saved in the dashboard later applies <a href="/guide/ui#when-a-saved-change-applies">without a restart</a>: <code>.app</code> stays the same object and points to the new App. A GitHub API URL saved there must be https on a public address; <code>CONNECTIONS_ALLOW_PRIVATE</code> allows a private one, never <code>http:</code>. <code>agents</code> restricts a module to those agents; a targeted module contributes git credentials only with <code>credentials</code> set, and they serve any agent&#39;s clone. The module without <code>agents</code> is the fallback, and <code>injectGithubContext(ctx)</code> picks by the run&#39;s agent. <code>setup</code> contributes <code>githubChannel()</code> (<code>options.channel</code>, the approval link from <code>PUBLIC_URL</code> unless <code>channel.approvalUrl</code> is given, the app&#39;s clock) to the app&#39;s channels, which the http module serves at <code>/channels/&lt;name&gt;</code>, and <code>githubAppCredentials(app, options.credentials)</code> to <code>AppToken.GIT_CREDENTIALS</code>, which <code>sandboxModule()</code> asks after its own sources and which answers nothing while the module is not configured (<code>credentials: false</code> contributes none); the first module&#39;s <code>engineCreated</code> hook provides the per-agent resolver over every module&#39;s <code>.app</code>. <code>@chamvi/app</code> is an optional peer: the main entry never imports it. See <a href="/guide/app#modules">Apps &amp; Modules</a>.</p><div class="language-ts"><button title="Copy Code" class="copy"></button><span class="lang">ts</span><pre class="shiki chamvi vp-code" tabindex="0"><code><span class="line"><span style="color:#80858F;">/*</span></span>
<span class="line"><span style="color:#80858F;"> * Copyright (c) 2026.</span></span>
<span class="line"><span style="color:#80858F;"> * Author Peter Placzek (tada5hi)</span></span>
<span class="line"><span style="color:#80858F;"> * For the full copyright and license information,</span></span>
<span class="line"><span style="color:#80858F;"> * view the LICENSE file that was distributed with this source code.</span></span>
<span class="line"><span style="color:#80858F;"> */</span></span>
<span class="line"></span>
<span class="line"><span style="color:#8EA7FF;">import</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> { Env, IContainer } </span><span style="color:#8EA7FF;">from</span><span style="color:#E7C58C;"> &#39;@chamvi/app&#39;</span><span style="color:#E3E5EA;">;</span></span>
<span class="line"><span style="color:#8EA7FF;">import</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> { DeclaredConnection, IEngine } </span><span style="color:#8EA7FF;">from</span><span style="color:#E7C58C;"> &#39;@chamvi/core&#39;</span><span style="color:#E3E5EA;">;</span></span>
<span class="line"><span style="color:#8EA7FF;">import</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> { GithubAppOptions, IDeferredGithubApp, IGithubApp } </span><span style="color:#8EA7FF;">from</span><span style="color:#E7C58C;"> &#39;../app/types.ts&#39;</span><span style="color:#E3E5EA;">;</span></span>
<span class="line"><span style="color:#8EA7FF;">import</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> { GithubChannelOptions } </span><span style="color:#8EA7FF;">from</span><span style="color:#E7C58C;"> &#39;../channel/types.ts&#39;</span><span style="color:#E3E5EA;">;</span></span>
<span class="line"><span style="color:#8EA7FF;">import</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> { GithubAppCredentialsOptions } </span><span style="color:#8EA7FF;">from</span><span style="color:#E7C58C;"> &#39;../credentials/types.ts&#39;</span><span style="color:#E3E5EA;">;</span></span>
<span class="line"></span>
<span class="line"><span style="color:#80858F;">/** \`githubChannel()\` options; \`approvalUrl\` defaults to the UI link from \`PUBLIC_URL\`, \`clock\` is the app&#39;s. */</span></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> GithubModuleChannelOptions = Omit&lt;GithubChannelOptions, </span><span style="color:#E7C58C;">&#39;app&#39;</span><span style="color:#E3E5EA;"> | </span><span style="color:#E7C58C;">&#39;clock&#39;</span><span style="color:#E3E5EA;"> | </span><span style="color:#E7C58C;">&#39;locks&#39;</span><span style="color:#E3E5EA;">&gt; &amp; {</span></span>
<span class="line"><span style="color:#80858F;">    /** Default the app&#39;s lock service (\`AppToken.LOCK_SERVICE\`). */</span></span>
<span class="line"><span style="color:#E3E5EA;">    locks?: GithubChannelOptions[</span><span style="color:#E7C58C;">&#39;locks&#39;</span><span style="color:#E3E5EA;">];</span></span>
<span class="line"><span style="color:#E3E5EA;">};</span></span>
<span class="line"></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> GithubModuleOptions = Partial&lt;GithubAppOptions&gt; &amp; {</span></span>
<span class="line"><span style="color:#80858F;">    /**</span></span>
<span class="line"><span style="color:#80858F;">     * The instance&#39;s name (agent-name rule), default \`github\`: its stored</span></span>
<span class="line"><span style="color:#80858F;">     * connection, the default channel name and the env prefix</span></span>
<span class="line"><span style="color:#80858F;">     * (\`GITHUB_&lt;NAME&gt;_*\`; the default instance keeps \`GITHUB_*\`).</span></span>
<span class="line"><span style="color:#80858F;">     */</span></span>
<span class="line"><span style="color:#E3E5EA;">    name?: string;</span></span>
<span class="line"><span style="color:#80858F;">    /**</span></span>
<span class="line"><span style="color:#80858F;">     * The agents this module serves. Without it the module is the fallback</span></span>
<span class="line"><span style="color:#80858F;">     * for every agent no other module targets; at most one module may omit it.</span></span>
<span class="line"><span style="color:#80858F;">     */</span></span>
<span class="line"><span style="color:#E3E5EA;">    agents?: </span><span style="color:#8EA7FF;">readonly</span><span style="color:#E3E5EA;"> string[];</span></span>
<span class="line"><span style="color:#80858F;">    /** Used as is; no env is read then, the connection is listed but not editable. */</span></span>
<span class="line"><span style="color:#E3E5EA;">    app?: IGithubApp;</span></span>
<span class="line"><span style="color:#80858F;">    /** Default \`process.env\`, read when the factory is called; format errors throw there, a missing value in \`setup\`. */</span></span>
<span class="line"><span style="color:#E3E5EA;">    env?: Env;</span></span>
<span class="line"><span style="color:#80858F;">    /** The channel&#39;s options; named comment slots use the app&#39;s lock service by default. */</span></span>
<span class="line"><span style="color:#E3E5EA;">    channel?: GithubModuleChannelOptions;</span></span>
<span class="line"><span style="color:#80858F;">    /**</span></span>
<span class="line"><span style="color:#80858F;">     * The App&#39;s git credentials (\`githubAppCredentials()\`), contributed to</span></span>
<span class="line"><span style="color:#80858F;">     * \`AppToken.GIT_CREDENTIALS\` for \`sandboxModule()\`&#39;s workspaces; they</span></span>
<span class="line"><span style="color:#80858F;">     * answer nothing while not configured. \`false\` contributes none. Default on for the fallback</span></span>
<span class="line"><span style="color:#80858F;">     * module; a module with \`agents\` contributes only when this is set.</span></span>
<span class="line"><span style="color:#80858F;">     */</span></span>
<span class="line"><span style="color:#E3E5EA;">    credentials?: false | GithubAppCredentialsOptions;</span></span>
<span class="line"><span style="color:#E3E5EA;">};</span></span>
<span class="line"></span>
<span class="line"><span style="color:#80858F;">/** The createGithubApp options env and the store can set; one variable and form field each. */</span></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> GithubEnvOption = </span><span style="color:#E7C58C;">&#39;appId&#39;</span><span style="color:#E3E5EA;"> | </span><span style="color:#E7C58C;">&#39;privateKey&#39;</span><span style="color:#E3E5EA;"> | </span><span style="color:#E7C58C;">&#39;webhookSecret&#39;</span><span style="color:#E3E5EA;"> | </span><span style="color:#E7C58C;">&#39;installationId&#39;</span><span style="color:#E3E5EA;"> | </span><span style="color:#E7C58C;">&#39;slug&#39;</span><span style="color:#E3E5EA;"> | </span><span style="color:#E7C58C;">&#39;baseUrl&#39;</span><span style="color:#E3E5EA;">;</span></span>
<span class="line"></span>
<span class="line"><span style="color:#80858F;">/** One module&#39;s part in the shared collection. */</span></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> GithubInstance = {</span></span>
<span class="line"><span style="color:#E3E5EA;">    name: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">    app: IGithubApp;</span></span>
<span class="line"><span style="color:#E3E5EA;">    channelName: string;</span></span>
<span class="line"><span style="color:#E3E5EA;">    agents?: </span><span style="color:#8EA7FF;">readonly</span><span style="color:#E3E5EA;"> string[];</span></span>
<span class="line"><span style="color:#80858F;">    /** Set once the instance&#39;s connection is resolved. */</span></span>
<span class="line"><span style="color:#E3E5EA;">    connection?: DeclaredConnection;</span></span>
<span class="line"><span style="color:#E3E5EA;">};</span></span>
<span class="line"></span>
<span class="line"><span style="color:#80858F;">/** The GitHub modules of one app; \`provided\` guards the resolver per engine. */</span></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> GithubInstances = {</span></span>
<span class="line"><span style="color:#E3E5EA;">    list: GithubInstance[];</span></span>
<span class="line"><span style="color:#E3E5EA;">    provided: WeakSet&lt;IEngine&gt;;</span></span>
<span class="line"><span style="color:#E3E5EA;">};</span></span>
<span class="line"></span>
<span class="line"><span style="color:#80858F;">/** What a load of an instance&#39;s connection needs, at the start and per reload. */</span></span>
<span class="line"><span style="color:#8EA7FF;">export</span><span style="color:#8EA7FF;"> type</span><span style="color:#E3E5EA;"> GithubInstanceInput = {</span></span>
<span class="line"><span style="color:#E3E5EA;">    container: IContainer;</span></span>
<span class="line"><span style="color:#E3E5EA;">    instance: GithubInstance;</span></span>
<span class="line"><span style="color:#E3E5EA;">    deferred: IDeferredGithubApp;</span></span>
<span class="line"><span style="color:#80858F;">    /** The variables as the start read them (\`snapshotGithubEnv()\`), so an env field never changes live. */</span></span>
<span class="line"><span style="color:#E3E5EA;">    env: Env;</span></span>
<span class="line"><span style="color:#E3E5EA;">    options: Partial&lt;GithubAppOptions&gt;;</span></span>
<span class="line"><span style="color:#80858F;">    /** Whether the dashboard may change the connection, which then offers a reload. */</span></span>
<span class="line"><span style="color:#E3E5EA;">    editable: boolean;</span></span>
<span class="line"><span style="color:#E3E5EA;">};</span></span></code></pre></div>`,45)])])}const h=n(p,[["render",o]]);export{d as __pageData,h as default};
