// <!-- GENERATED FILE: DO NOT EDIT MANUALLY -->
export class GatewayError extends Error {
  constructor(code, message, status = 400, details = {}) { super(message); this.name = 'GatewayError'; this.code = code; this.status = status; this.details = details; }
}
export function fail(code, message, status = 400, details = {}) { throw new GatewayError(code, message, status, details); }
