import type { ReactNode } from 'react';
import { can, menuFor, requireUser, ROLE_LABEL, viewAsChoices } from '@/modules/access';
import { appDb } from '@/db';
import { branchesFor, currentBranch } from '@/modules/org';
import { BranchPicker } from '@/ui/shell/branch-picker';
import { PersonMenu } from '@/ui/shell/person-menu';
import { PhoneTabs } from '@/ui/shell/phone-tabs';
import { Sidebar } from '@/ui/shell/sidebar';
import { ToastProvider } from '@/ui/toast';
import { ViewingBanner } from '@/ui/shell/viewing-banner';

/** The frame around every staff screen: menu, top bar, and the phone's bottom tabs. */
export default async function StaffLayout({ children }: { children: ReactNode }) {
  const user = await requireUser();
  const menu = menuFor(user.role);
  const [branches, branch, choices] = await Promise.all([
    branchesFor(user),
    currentBranch(user),
    can(user.actor.role, 'view_as.use') ? viewAsChoices(appDb()) : [],
  ]);
  // Marketing is not tied to a branch and has no branch screens, so it gets no picker.
  const showBranch = branch !== null && can(user.role, 'calendar.view');
  return (
    <div className="shell">
      <Sidebar menu={menu} />
      <div className="page">
        {user.viewingAs ? (
          <ViewingBanner name={user.staff.fullName} roleLabel={ROLE_LABEL[user.role]} />
        ) : null}
        <div className="topbar">
          {showBranch ? <BranchPicker branches={branches} currentId={branch.id} /> : null}
          <span className="spacer" />
          <PersonMenu
            name={user.staff.fullName}
            roleLabel={ROLE_LABEL[user.role]}
            viewingAsId={user.viewingAs ? user.staff.id : undefined}
            choices={choices.map((choice) => ({
              id: choice.id,
              fullName: choice.fullName,
              roleLabel: ROLE_LABEL[choice.role],
            }))}
          />
        </div>
        <ToastProvider>
          <main>{children}</main>
        </ToastProvider>
        <p className="sample-foot">Demo, sample data</p>
      </div>
      <PhoneTabs menu={menu} />
    </div>
  );
}
