import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

export function PageHeading({
  icon: Icon,
  title,
  subtitle,
  action
}: {
  icon: LucideIcon;
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <header className="page-heading">
      <div className="page-heading__main">
        <span className="page-heading__icon" aria-hidden="true">
          <Icon size={21} strokeWidth={1.9} />
        </span>
        <div>
          <h1>{title}</h1>
          {subtitle ? <p className="muted">{subtitle}</p> : null}
        </div>
      </div>
      {action ? <div className="page-heading__action">{action}</div> : null}
    </header>
  );
}
