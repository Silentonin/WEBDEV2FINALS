import { useCallback, useEffect, useState } from 'react';
import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const supabase = url && key ? createClient(url, key) : null;

// `tick` goes up whenever this department's data may have changed. Put it in a useEffect's
// dependencies to refetch. Call refresh() after your own changes, so they show even without Realtime.
export default function useLiveBudget(departmentId) {
  const [tick, setTick] = useState(0);
  const [status, setStatus] = useState(supabase ? 'connecting' : 'off');
  const refresh = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    if (!supabase) return;
    let timer;
    let channel;
    let stopped = false;
    // One action can ping several times (request + department), so wait a moment and refetch once
    const soon = () => {
      clearTimeout(timer);
      timer = setTimeout(refresh, 300);
    };

    async function connect() {
      const topic = `budget:${departmentId}`;
      // Finish removing any channel left by the previous page, or supabase-js hands that one back
      const old = supabase.getChannels().filter((c) => c.topic === `realtime:${topic}`);
      await Promise.all(old.map((c) => supabase.removeChannel(c)));
      if (stopped) return;
      channel = supabase
        .channel(topic)
        .on('broadcast', { event: 'changed' }, soon)
        .subscribe((s) => {
          if (stopped) return;
          setStatus(s === 'SUBSCRIBED' ? 'live' : 'connecting');
          if (s === 'SUBSCRIBED') soon(); // catch up on anything missed while disconnected
        });
    }
    connect();

    return () => {
      stopped = true;
      clearTimeout(timer);
      if (channel) supabase.removeChannel(channel);
    };
  }, [departmentId, refresh]);

  // Without a live connection, at least refresh when the person comes back to the tab
  useEffect(() => {
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [refresh]);

  return { tick, status, refresh };
}
