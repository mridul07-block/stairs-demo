'use client';

import { useState } from 'react';
import { Icon } from '../icon';
import { TEXT_COOKIE } from './text-cookie';

/** "Bigger text": 18 px becomes 21 px everywhere. Remembered on this device for a year. */
export function TextSize({ bigger }: { bigger: boolean }) {
  const [on, setOn] = useState(bigger);
  return (
    <button
      type="button"
      className="textsize"
      aria-pressed={on}
      onClick={() => {
        const next = !on;
        setOn(next);
        document.documentElement.classList.toggle('bigger', next);
        document.cookie = `${TEXT_COOKIE}=${next ? 'bigger' : 'normal'}; path=/; max-age=31536000; samesite=lax`;
      }}
    >
      <Icon name="text" />
      <span>Bigger text</span>
    </button>
  );
}
