export const runtimeFiles: string[];
export function isVersion(value: unknown): value is string;
export function compareVersions(a: string, b: string): number;
export function installedVersions(base: string): Promise<string[]>;
export function isVersionReady(base: string, version: string): Promise<boolean>;
export function installVersion(base: string, version: string, contents: Uint8Array[]): Promise<void>;
