import { createContext, useContext } from 'react';

export const AppStateContext = createContext(null);

export function useApp() {
  const ctx = useContext(AppStateContext);
  if (!ctx) throw new Error('useApp must be used inside <AppProvider>');
  return ctx;
}
