import { useId, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { NavLink } from "react-router";

type SectionLink = { to: string; label: string };
const casePath = "/interface/cases";

export function SectionNavigation({ tabs, section, path, title, search, foldout }: {
  tabs: SectionLink[]; section: string; path: string; title: string; search: string; foldout: boolean;
}) {
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const navId = useId();
  const isNested = (tab: SectionLink) => tab.to === casePath && path.startsWith(`${casePath}/`);
  const current = tabs.find(tab => tab.to === path || isNested(tab))?.label ?? title;
  const nav = <nav id={navId} className="wp-section-tabs" aria-label={`${section} sections`} data-foldout-open={open}
    onKeyDown={event => {
      if (event.key !== "Escape" || !open) return;
      event.stopPropagation();
      setOpen(false);
      toggle.current?.focus();
    }}>
    {tabs.map(tab => <NavLink end key={tab.to} to={tab.to + search} aria-current={isNested(tab) ? "page" : undefined}
      onClick={() => {
        setOpen(false);
        if (open && tab.to === path) toggle.current?.focus();
      }} className={({ isActive }) => isActive || isNested(tab) ? "active" : ""}>{tab.label}</NavLink>)}
  </nav>;
  if (!foldout) return nav;
  return <div className="wp-dm-foldout">
    <button ref={toggle} type="button" className="wp-dm-foldout-toggle" aria-expanded={open} aria-controls={navId}
      onClick={() => setOpen(!open)}>
      <span>DM tools</span><strong>{current}</strong><ChevronDown size={18} aria-hidden="true"/>
    </button>
    {nav}
  </div>;
}
