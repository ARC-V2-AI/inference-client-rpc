export class RpcError extends Error {
    code;
    data;
    constructor(code, message, data) {
        super(message);
        this.name = "RpcError";
        this.code = code;
        this.data = data;
    }
}
export class RpcProcessError extends Error {
    exitCode;
    signal;
    constructor(message, exitCode = null, signal = null) {
        super(message);
        this.name = "RpcProcessError";
        this.exitCode = exitCode;
        this.signal = signal;
    }
}
export class RpcProtocolError extends Error {
    constructor(message) {
        super(message);
        this.name = "RpcProtocolError";
    }
}
