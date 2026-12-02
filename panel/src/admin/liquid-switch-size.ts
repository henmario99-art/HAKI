export interface LiquidSwitchProps {
  label: string;
  value: boolean;
  /** Colours of its track (#RRGGBB). */
  on: string;
  off: string;
  onChange: (value: boolean) => void;
}

/** Measured on the native iOS 26 switch (pt). */
export const SWITCH = { width: 64, height: 28, knob: 39, inset: 2 };
