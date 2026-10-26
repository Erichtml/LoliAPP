// <!-- GENERATED FILE: DO NOT EDIT MANUALLY -->
// Track written paths, not reads. A heartbeat must never enumerate/serialize message history.
export function trackMutations(state, mark) {
  const rawByProxy = new WeakMap();
  const cache = new WeakMap();
  const assigned = new ChangedPaths();
  const unwrap = value => rawByProxy.get(value) || value;
  function clean(value, seen = new WeakSet()) {
    if (!value || typeof value !== 'object') return value;
    const raw = unwrap(value);
    if (raw !== value) return JSON.parse(JSON.stringify(raw));
    if (seen.has(raw)) return raw;
    seen.add(raw);
    for (const key of Object.keys(raw)) {
      const next = clean(raw[key], seen);
      if (next !== raw[key]) raw[key] = next;
    }
    return raw;
  }
  function wrap(target, keys) {
    if (!target || typeof target !== 'object') return target;
    let byPath = cache.get(target);
    if (!byPath) { byPath = new Map(); cache.set(target, byPath); }
    const id = JSON.stringify(keys);
    if (byPath.has(id)) return byPath.get(id);
    const proxy = new Proxy(target, {
      get(object, key) { return typeof key === 'symbol' ? object[key] : wrap(object[key], [...keys, key]); },
      set(object, key, value) {
        if (typeof key !== 'string' || (!keys.length && key === '__bixiaStateJournal')) throw new Error('STATE_INVALID_KEY');
        const next = clean(value);
        if (Object.hasOwn(object, key) && Object.is(object[key], next)) return true;
        const previousLength = Array.isArray(object) ? object.length : null;
        if (Array.isArray(object) && key === 'length') object.length = next;
        else Object.defineProperty(object, key, { value: next, enumerable: true, configurable: true, writable: true });
        mark([...keys, key]);
        if (next && typeof next === 'object') assigned.add([...keys, key]);
        if (previousLength !== null && object.length !== previousLength) mark([...keys, 'length']);
        return true;
      },
      deleteProperty(object, key) {
        if (!Object.hasOwn(object, key)) return true;
        const result = Reflect.deleteProperty(object, key);
        if (result) mark([...keys, key]);
        return result;
      },
      defineProperty() { throw new Error('STATE_DEFINE_PROPERTY_UNSUPPORTED'); },
      setPrototypeOf() { throw new Error('STATE_PROTOTYPE_CHANGE_UNSUPPORTED'); },
    });
    rawByProxy.set(proxy, target);
    byPath.set(id, proxy);
    return proxy;
  }
  return {
    state: wrap(state, []),
    finish() {
      // Detach only assigned subtrees at the transaction boundary. This preserves
      // edits through a newly assigned local variable, but never keeps cross-path
      // aliases or transaction proxies in the persisted JSON tree.
      for (const operation of assigned.operations(state)) {
        if (operation.type !== 'set') continue;
        let parent = state;
        for (const key of operation.path.slice(0, -1)) parent = parent[key];
        Object.defineProperty(parent, operation.path.at(-1), {
          value: operation.value, writable: true, enumerable: true, configurable: true,
        });
      }
    },
  };
}

export class ChangedPaths {
  constructor() { this.root = { children: new Map(), changed: false }; this.size = 0; }
  add(path) {
    let node = this.root;
    for (const key of path) {
      if (node.changed) return;
      if (!node.children.has(key)) node.children.set(key, { children: new Map(), changed: false });
      node = node.children.get(key);
    }
    if (node.changed) return;
    node.changed = true;
    node.children.clear();
    this.size++;
  }
  operations(state) {
    const result = [];
    const visit = (node, keys, value, present) => {
      if (node.changed) {
        if (!present || value === undefined) result.push({ type: 'delete', path: keys });
        else result.push({ type: 'set', path: keys, value });
        return;
      }
      for (const [key, child] of node.children) {
        const exists = value != null && Object.hasOwn(value, key);
        visit(child, [...keys, key], exists ? value[key] : undefined, exists);
      }
    };
    visit(this.root, [], state, true);
    // Normalize undefined/NaN and detach data before writing; only touched paths are serialized.
    return JSON.parse(JSON.stringify(result));
  }
}
