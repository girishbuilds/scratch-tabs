import { useMemo } from 'react';
import { useJmespath } from './useJmespath';
import { stringifyRestored } from '../../../services/pipeline/exactJson';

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
      return stringifyRestored(results, content, 2).json;
    } catch {
      return String(results);
    }
  }, [results, error, content]);

  return { text, error };
}
