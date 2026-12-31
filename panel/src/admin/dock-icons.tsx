// Web only. The bottom bar's icons, plain and filled (selected), drawn from the
// Lucide outlines. In the filled ones the details are cut out, not painted, so
// they let the glass show.
import { useId, type ReactNode } from "react";

type Shape = { body: ReactNode; details: ReactNode };

const RECEIPT =
  "M4 3a1 1 0 0 1 1-1 1.3 1.3 0 0 1 .7.2l.933.6a1.3 1.3 0 0 0 1.4 0l.934-.6a1.3 1.3 0 0 1 1.4 0l.933.6a1.3 1.3 0 0 0 1.4 0l.933-.6a1.3 1.3 0 0 1 1.4 0l.934.6a1.3 1.3 0 0 0 1.4 0l.933-.6A1.3 1.3 0 0 1 19 2a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1 1.3 1.3 0 0 1-.7-.2l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.934.6a1.3 1.3 0 0 1-1.4 0l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-1.4 0l-.934-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-.7.2 1 1 0 0 1-1-1z";

const SHAPES = {
  bag: {
    body: (
      <path d="M3.4 5.467a2 2 0 0 0-.4 1.2V20a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6.667a2 2 0 0 0-.4-1.2l-2-2.667A2 2 0 0 0 17 2H7a2 2 0 0 0-1.6.8z" />
    ),
    details: (
      <>
        <path d="M16 10a4 4 0 0 1-8 0" />
        <path d="M3.103 6.034h17.794" />
      </>
    ),
  },
  box: {
    body: (
      <path d="M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z" />
    ),
    details: (
      <>
        <path d="M12 22V12" />
        <path d="M3.29 7 12 12l8.71-5" />
        <path d="m7.5 4.27 9 5.15" />
      </>
    ),
  },
  receipt: {
    body: <path d={RECEIPT} />,
    details: (
      <>
        <path d="M13 16H8" />
        <path d="M14 8H8" />
        <path d="M16 12H8" />
      </>
    ),
  },
  card: {
    body: <rect width="20" height="14" x="2" y="5" rx="2" />,
    details: (
      <>
        <path d="M2 10h20" />
        <path d="M6 14.5h2" />
      </>
    ),
  },
  person: {
    body: (
      <>
        <circle cx="12" cy="8" r="5" />
        <path d="M20 21a8 8 0 0 0-16 0" />
      </>
    ),
    details: null,
  },
} satisfies Record<string, Shape>;

export type DockIconName = keyof typeof SHAPES;

export function DockIcon({
  name,
  size,
  color,
  filled = false,
}: {
  name: DockIconName;
  size: number;
  color: string;
  filled?: boolean;
}) {
  const id = useId();
  const { body, details }: Shape = SHAPES[name];
  const frame = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    // WhatsApp's line, read off Mario's screenshots (31/12): 1.5 pt on the
    // bar, where these 24 units are 25 pt.
    strokeWidth: 1.44,
    strokeLinecap: "round",
    strokeLinejoin: "round",
    "aria-hidden": true,
  } as const;
  if (!filled)
    return (
      <svg {...frame} fill="none" stroke={color}>
        {body}
        {details}
      </svg>
    );
  return (
    <svg {...frame} fill={color} stroke={color}>
      <mask
        id={id}
        maskUnits="userSpaceOnUse"
        x="0"
        y="0"
        width="24"
        height="24"
      >
        <rect width="24" height="24" fill="white" stroke="none" />
        {/* dock-paint.ts cuts these out of its picture too. */}
        <g data-cut fill="none" stroke="black">
          {details}
        </g>
      </mask>
      <g mask={`url(#${id})`}>{body}</g>
    </svg>
  );
}
