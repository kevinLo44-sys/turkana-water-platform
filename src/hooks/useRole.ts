import { useEffect, useState } from 'react';
import type { Role } from '../types';

const KEY = 'twp-role';

function readRole(): Role {
  try {
    return localStorage.getItem(KEY) === 'manager' ? 'manager' : 'field';
  } catch {
    return 'field';
  }
}

let role: Role = typeof localStorage === 'undefined' ? 'field' : readRole();
const listeners = new Set<(next: Role) => void>();

export function setRole(next: Role): void {
  role = next;
  try {
    localStorage.setItem(KEY, next);
  } catch {
    // The choice still applies for this visit if storage is blocked.
  }
  listeners.forEach((listener) => listener(role));
}

export function useRole(): [Role, (next: Role) => void] {
  const [current, setCurrent] = useState(role);
  useEffect(() => {
    const listener = (next: Role) => setCurrent(next);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);
  return [current, setRole];
}
