import { Link } from '@tanstack/react-router';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown } from '@/components/icons';
import { cn } from '@/lib/utils';
import { findActiveNav, type NavGroup } from './navigation';

interface SidebarNavProps {
  groups: NavGroup[];
  pathname: string;
  /** Icon-only rail (desktop). Parent buttons then ask the shell to expand. */
  collapsed?: boolean;
  badges?: Record<string, number>;
  onNavigate?: () => void;
  onExpandRequest?: () => void;
}

const itemBase =
  'sp-focus group/item relative flex min-h-[44px] items-center gap-3 rounded-xl px-3 py-2 text-[0.9375rem] no-underline';

/**
 * Parent menu → submenu navigation. A group opens when it holds the current page and any
 * group can be toggled by hand; groups marked `direct` are plain links.
 */
export function SidebarNav({
  groups,
  pathname,
  collapsed = false,
  badges = {},
  onNavigate,
  onExpandRequest,
}: SidebarNavProps) {
  const { t } = useTranslation();
  const baseId = useId();
  const active = findActiveNav(groups, pathname);
  const [open, setOpen] = useState<Record<string, boolean>>(() =>
    active ? { [active.group.id]: true } : {},
  );

  // Open the group of a newly visited page (adjusting state while rendering, not in an effect).
  const activeGroupId = active?.group.id;
  const [seenGroupId, setSeenGroupId] = useState(activeGroupId);
  if (activeGroupId !== seenGroupId) {
    setSeenGroupId(activeGroupId);
    if (activeGroupId) setOpen((prev) => ({ ...prev, [activeGroupId]: true }));
  }

  const label = (key: string) => t(`nav.menu.${key}`);

  return (
    <nav aria-label={t('nav.shell.main_menu')} className="flex flex-col gap-1">
      {groups.map((group) => {
        const GroupIcon = group.icon;
        const groupActive = active?.group.id === group.id;
        const first = group.items[0];

        if (group.direct && first) {
          const isCurrent = active?.item.to === first.to;
          return (
            <Link
              key={group.id}
              to={first.to}
              onClick={onNavigate}
              aria-current={isCurrent ? 'page' : undefined}
              aria-label={collapsed ? label(first.labelKey) : undefined}
              title={collapsed ? label(first.labelKey) : undefined}
              className={cn(
                itemBase,
                collapsed && 'justify-center px-0',
                isCurrent
                  ? 'bg-action font-semibold text-on-action shadow-sm'
                  : 'font-medium text-text hover:bg-surface-subtle',
              )}
            >
              <GroupIcon className="size-5 shrink-0" aria-hidden="true" />
              {!collapsed ? <span className="truncate">{label(first.labelKey)}</span> : null}
            </Link>
          );
        }

        const expanded = !collapsed && Boolean(open[group.id]);
        const panelId = `${baseId}-${group.id}`;
        const groupBadge = group.items.reduce((sum, item) => sum + (badges[item.to] ?? 0), 0);

        return (
          <div key={group.id}>
            <button
              type="button"
              aria-expanded={collapsed ? undefined : expanded}
              aria-controls={collapsed ? undefined : panelId}
              aria-label={collapsed ? label(group.labelKey) : undefined}
              title={collapsed ? label(group.labelKey) : undefined}
              onClick={() => {
                if (collapsed) {
                  setOpen((prev) => ({ ...prev, [group.id]: true }));
                  onExpandRequest?.();
                  return;
                }
                setOpen((prev) => ({ ...prev, [group.id]: !prev[group.id] }));
              }}
              className={cn(
                itemBase,
                'w-full text-left',
                collapsed && 'justify-center px-0',
                groupActive
                  ? 'bg-action-soft font-semibold text-action-soft-text'
                  : 'font-medium text-text hover:bg-surface-subtle',
              )}
            >
              <GroupIcon className="size-5 shrink-0" aria-hidden="true" />
              {!collapsed ? (
                <>
                  <span className="min-w-0 flex-1 truncate">{label(group.labelKey)}</span>
                  {!expanded && groupBadge > 0 ? (
                    <span className="num rounded-full bg-accent-soft px-2 py-0.5 text-xs font-bold text-accent-text">
                      {groupBadge}
                    </span>
                  ) : null}
                  <ChevronDown
                    className={cn('size-4 shrink-0 text-text-muted transition-transform', expanded && 'rotate-180')}
                    aria-hidden="true"
                  />
                </>
              ) : null}
            </button>

            {expanded ? (
              <ul id={panelId} className="mt-1 mb-1 ml-5 space-y-0.5 border-l-2 border-divider pl-3">
                {group.items.map((item) => {
                  const ItemIcon = item.icon;
                  const isCurrent = active?.item.to === item.to;
                  const count = badges[item.to];
                  return (
                    <li key={item.to}>
                      <Link
                        to={item.to}
                        onClick={onNavigate}
                        aria-current={isCurrent ? 'page' : undefined}
                        className={cn(
                          itemBase,
                          'min-h-[42px] py-1.5',
                          isCurrent
                            ? 'bg-action font-semibold text-on-action shadow-sm'
                            : 'font-medium text-text-muted hover:bg-surface-subtle hover:text-text',
                        )}
                      >
                        <ItemIcon className="size-[1.125rem] shrink-0" aria-hidden="true" />
                        <span className="min-w-0 flex-1 truncate">{label(item.labelKey)}</span>
                        {count && count > 0 ? (
                          <span className="num rounded-full bg-accent-soft px-2 py-0.5 text-xs font-bold text-accent-text">
                            {count}
                          </span>
                        ) : null}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </div>
        );
      })}
    </nav>
  );
}
