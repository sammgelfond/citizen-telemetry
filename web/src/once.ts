/**
 * What is worked out from a message's values, once for all who show it: the page is given new values at each message, and
 * never changes them. What it gives is shared: read it, do not change it.
 */
export function oncePer<V extends object, T>(work: (values: V) => T): (values: V) => T {
  const known = new WeakMap<V, { it: T }>();
  return (values) => {
    let had = known.get(values);
    if (!had) known.set(values, (had = { it: work(values) }));
    return had.it;
  };
}
