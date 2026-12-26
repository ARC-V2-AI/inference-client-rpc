export declare class RpcError extends Error {
    readonly code: number;
    readonly data: unknown;
    constructor(code: number, message: string, data?: unknown);
}
export declare class RpcProcessError extends Error {
    readonly exitCode: number | null;
    readonly signal: string | null;
    constructor(message: string, exitCode?: number | null, signal?: string | null);
}
export declare class RpcProtocolError extends Error {
    constructor(message: string);
}
