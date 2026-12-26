export class RpcError extends Error {
  readonly code: number;
  readonly data: unknown;

  constructor(code: number, message: string, data?: unknown) {
    super(message);
    this.name = "RpcError";
    this.code = code;
    this.data = data;
  }
}

export class RpcProcessError extends Error {
  readonly exitCode: number | null;
  readonly signal: string | null;

  constructor(
    message: string,
    exitCode: number | null = null,
    signal: string | null = null,
  ) {
    super(message);
    this.name = "RpcProcessError";
    this.exitCode = exitCode;
    this.signal = signal;
  }
}

export class RpcProtocolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RpcProtocolError";
  }
}
