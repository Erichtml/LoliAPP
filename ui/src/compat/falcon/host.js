// Resolve on each call so Falcon lifecycle and local test hosts can provide it late.
export const hostRuntime = () => typeof $falcon === 'undefined' ? undefined : $falcon;
