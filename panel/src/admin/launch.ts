import { createContext, useContext } from "react";

/** The launch clip is over and the screens can be seen. */
export const LaunchReady = createContext(true);
export const useLaunchReady = () => useContext(LaunchReady);
/** Length of a screen's entrance, sections included (ms). */
export const entranceMs = 720;
