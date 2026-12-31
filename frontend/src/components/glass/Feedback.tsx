import { CircleAlert, Leaf } from "lucide-react";

export function Empty({
  title,
  children,
}: {
  title: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="empty">
      <span className="icon-tile">
        <Leaf size={22} />
      </span>
      <h3>{title}</h3>
      {children && <p>{children}</p>}
    </div>
  );
}

export function ErrorMessage({ error }: { error: unknown }) {
  return (
    <div role="alert" className="error">
      <CircleAlert size={17} />
      {error instanceof Error ? error.message : "Something went wrong."}
    </div>
  );
}

export function Loading() {
  return (
    <div aria-label="Loading" role="status" className="skeleton">
      <span />
      <span />
      <span />
    </div>
  );
}
