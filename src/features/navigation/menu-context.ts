import { createContext, useContext } from 'react';

/** Opens the glass side menu. Does nothing outside the signed-in app. */
export const OpenMenuContext = createContext<() => void>(() => undefined);

export const useOpenMenu = () => useContext(OpenMenuContext);
