/**
 * dsh-codex-ux host half. The plugin is browser-only UI: this empty apply lets
 * the package appear as a normal Loader entry, and the browser half ships
 * through exports["./client"], discovered from dsh.client in package.json.
 */

/** Host plugin body — no host-side behavior for this UI plugin. */
export function apply(): void {}
