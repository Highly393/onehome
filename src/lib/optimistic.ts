import type { QueryClient, QueryKey } from '@tanstack/react-query';

/**
 * Shows a change on screen before the server answers, and puts things back if
 * it fails. `patch` runs on everything cached under `queryKey`. Pass the result
 * as `onMutate`, and `rollBack` as `onError`; refresh in `onSettled` as usual.
 */
export function optimistic<V, D>(qc: QueryClient, queryKey: QueryKey, patch: (cached: D, input: V) => D) {
  return async (input: V) => {
    // A reply already on its way would overwrite the change with the old value.
    await qc.cancelQueries({ queryKey });
    const before = qc.getQueriesData<D>({ queryKey });
    for (const [key, data] of before) if (data !== undefined) qc.setQueryData<D>(key, patch(data, input));
    return { undo: () => before.forEach(([key, data]) => qc.setQueryData(key, data)) };
  };
}

export const rollBack = (_error: unknown, _input: unknown, context: { undo: () => void } | undefined) => context?.undo();
