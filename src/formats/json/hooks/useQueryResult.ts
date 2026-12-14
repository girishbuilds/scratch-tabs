import { useMemo } from 'react';
import { useJmespath } from './useJmespath';

export interface QueryResultValue {
  text: string;
  error: string | null;
}

/** Runs the query once, for both the bar (copy/export) and the result pane. */
export function useQueryResult(content: string, query: string): QueryResultValue {
  const { results, error } = useJmespath(content, query);

  const text = useMemo(() => {
    if (error) return error;
    if (results === null) return '';
    try {
      return JSON.stringify(results, null, 2);
    } catch {
      return String(results);
    }
  }, [results, error]);

  return { text, error };
}
