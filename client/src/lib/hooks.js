import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api.js';

/** Loads a GET endpoint; reload() refetches. Pass null as url to skip. */
export function useApi(url, { interval = 0 } = {}) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(!!url);
  const seq = useRef(0);

  const load = useCallback(
    async (silent = false) => {
      if (!url) return;
      const id = ++seq.current;
      if (!silent) setLoading(true);
      try {
        const d = await api.get(url);
        if (id === seq.current) {
          setData(d);
          setError(null);
        }
      } catch (e) {
        if (id === seq.current) setError(e);
      } finally {
        if (id === seq.current) setLoading(false);
      }
    },
    [url],
  );

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!interval || !url) return undefined;
    const t = setInterval(() => load(true), interval);
    const onRefresh = () => load(true);
    window.addEventListener('data:changed', onRefresh);
    return () => {
      clearInterval(t);
      window.removeEventListener('data:changed', onRefresh);
    };
  }, [interval, load, url]);

  return { data, error, loading, reload: load, setData };
}

/** Tells every live view (dashboard, notification bell) that records changed. */
export const announceChange = () => window.dispatchEvent(new CustomEvent('data:changed'));

export function useDebounced(value, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** Adds the "in" class when the element scrolls into view (subtle reveal animation). */
export function useReveal() {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    // Phones: no reveal animation (see .reveal in index.css), so nothing to observe.
    if (window.matchMedia('(max-width: 767px)').matches) {
      el.classList.add('in');
      return undefined;
    }
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          el.classList.add('in');
          io.disconnect();
        }
      },
      { threshold: 0.05, rootMargin: '0px 0px 80px 0px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return ref;
}

/**
 * Copies each admin table's column headings onto its cells (data-label), so that on phones the CSS in index.css
 * can show every row as a card with "Label  value" lines. Runs on the whole admin area, modals included.
 */
export function useStackedTables() {
  useEffect(() => {
    let frame = 0;
    const label = () => {
      frame = 0;
      document.querySelectorAll('.table-wrap > table.tbl').forEach((table) => {
        const heads = [...table.querySelectorAll(':scope > thead > tr:last-child > th')].map((th) => th.textContent.trim());
        if (!heads.length) return;
        table.querySelectorAll(':scope > tbody > tr').forEach((tr) => {
          let col = 0;
          for (const td of tr.children) {
            const span = td.colSpan || 1;
            const text = span > 1 ? '' : heads[col] || '';
            if (td.getAttribute('data-label') !== text) td.setAttribute('data-label', text);
            col += span;
          }
        });
      });
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(label);
    };
    schedule();
    const mo = new MutationObserver(schedule);
    mo.observe(document.body, { childList: true, subtree: true });
    return () => {
      mo.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);
}
