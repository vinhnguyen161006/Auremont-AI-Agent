import type { ReactNode } from "react";

interface AdminPageHeaderProps {
  title: string;
  description: ReactNode;
  actions?: ReactNode;
}

/** Shared heading for every workspace page, so titles and actions always sit in the same place. */
export function AdminPageHeader({ title, description, actions }: AdminPageHeaderProps) {
  return (
    <header className="page-head">
      <div>
        <h1 className="page-title">{title}</h1>
        <p className="page-sub">{description}</p>
      </div>
      {actions ? <div className="page-actions">{actions}</div> : null}
    </header>
  );
}
