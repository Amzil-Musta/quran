import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import type { IsoDate } from '../types/common';
import { getTodayIsoDate } from '../utils/date';

/**
 * Returns the device's local YYYY-MM-DD and refreshes automatically
 * when the app returns to the foreground (handles midnight rollovers).
 */
export function useTodayKey(): IsoDate {
  const [today, setToday] = useState<IsoDate>(() => getTodayIsoDate());

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        const current = getTodayIsoDate();
        setToday((prev) => (prev === current ? prev : current));
      }
    });
    return () => sub.remove();
  }, []);

  return today;
}
