'use client';

import { Dialog } from '@base-ui/react/dialog';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import type { Section } from '@/modules/access';
import { Icon } from '../icon';
import { NavLink } from './nav-link';

/**
 * The menu on a phone: the first sections along the bottom. When there are more than five, the
 * last place opens a list of them all.
 */
export function PhoneTabs({ menu }: { menu: Section[] }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const fits = menu.length <= 5;
  const shown = fits ? menu : menu.slice(0, 4);
  return (
    <nav
      className="tabs"
      aria-label="Main, phone"
      style={{ gridTemplateColumns: `repeat(${fits ? shown.length : 5}, 1fr)` }}
    >
      {shown.map((section) => (
        <NavLink key={section.key} href={section.path}>
          <Icon name={section.icon} />
          <span>{section.label}</span>
        </NavLink>
      ))}
      {fits ? null : (
        <Dialog.Root open={open} onOpenChange={setOpen}>
          <Dialog.Trigger>
            <Icon name="more" />
            <span>More</span>
          </Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Backdrop className="scrim" />
            <Dialog.Popup className="sheet">
              <div className="sheet-head">
                <Dialog.Title>All sections</Dialog.Title>
                <Dialog.Close className="round" aria-label="Close">
                  <Icon name="close" />
                </Dialog.Close>
              </div>
              <div className="sheet-body">
                <div className="all">
                  {menu.map((section) => (
                    <Link
                      key={section.key}
                      href={section.path}
                      aria-current={pathname === section.path ? 'page' : undefined}
                      onClick={() => {
                        setOpen(false);
                      }}
                    >
                      <Icon name={section.icon} />
                      <span>{section.label}</span>
                    </Link>
                  ))}
                </div>
              </div>
            </Dialog.Popup>
          </Dialog.Portal>
        </Dialog.Root>
      )}
    </nav>
  );
}
