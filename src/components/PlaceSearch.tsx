import { useEffect, useState } from 'react';
import { searchNorway } from '../lib/geocode';
import type { Gateway } from '../types';

/** Freie Ortssuche in Norwegen für einen eigenen Start- oder Zielpunkt. */
export function PlaceSearch({
  onPick,
  placeholder,
  scope = 'norway',
}: {
  onPick: (g: Gateway) => void;
  placeholder?: string;
  scope?: 'norway' | 'europe';
}) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState<Gateway[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (q.trim().length < 2) {
      setResults([]);
      return;
    }
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      setLoading(true);
      searchNorway(q, ctrl.signal, scope)
        .then((r) => {
          setResults(r);
          setError(null);
        })
        .catch((e: unknown) => {
          if ((e as Error).name !== 'AbortError') setError('Suche gerade nicht erreichbar.');
        })
        .finally(() => setLoading(false));
    }, 300);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q, scope]);

  return (
    <div className="place-search">
      <input
        type="search"
        value={q}
        placeholder={placeholder ?? 'Ort in Norwegen suchen …'}
        onChange={(e) => setQ(e.target.value)}
        aria-label="Ort suchen"
      />
      {loading && <div className="field-hint">Suche …</div>}
      {error && <div className="field-hint error">{error}</div>}
      {results.length > 0 && (
        <ul className="search-results">
          {results.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                onClick={() => {
                  onPick(r);
                  setQ('');
                  setResults([]);
                }}
              >
                <strong>{r.name}</strong>
                {r.label && <span>{r.label}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
