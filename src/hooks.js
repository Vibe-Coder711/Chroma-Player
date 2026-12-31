import { useEffect, useState } from 'react';

// Re-renders ONLY the component that uses it (not the whole app) when the song time changes.
export function useAudioTime(audioRef, enabled = true) {
  const [t, setT] = useState(0);
  useEffect(() => {
    const a = audioRef.current;
    if (!a || !enabled) return;
    setT(a.currentTime);
    const on = () => setT(a.currentTime);
    a.addEventListener('timeupdate', on);
    a.addEventListener('seeked', on);
    return () => { a.removeEventListener('timeupdate', on); a.removeEventListener('seeked', on); };
  }, [audioRef, enabled]);
  return t;
}
