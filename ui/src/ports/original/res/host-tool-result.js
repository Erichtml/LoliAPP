// Tool result delivery is HTTP only; no cross-application events or file mailboxes.
export async function finishHostTool(M, req, caller, value) {
  if (!req) return false;
  M = M && M.default ? M.default : M;
  if (!M || !M.Fetch || !M.Fetch.fetch) return false;
  try {
    const res = await M.Fetch.fetch('http://127.0.0.1:18090/app/tool/finish', {
      method: 'POST', timeout: 5, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ req: req, value: value || null, cancelled: !value })
    });
    if (Number(res.status || 200) !== 200) return false;
    if (value && caller && /^falcon:\/\/80016877642413(?:59|60|61)\/index$/.test(caller)) $falcon.navTo(caller);
    return true;
  } catch (e) { return false; }
}
