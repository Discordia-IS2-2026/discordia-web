import type { PropsWithChildren } from 'react';

interface PageShellProps extends PropsWithChildren {
  title: string;
  description: string;
}

export function PageShell({ title, description, children }: PageShellProps) {
  return (
    <main className="page-shell">
      <section className="card">
        <p className="eyebrow">Discordia</p>
        <h1>{title}</h1>
        <p>{description}</p>
        {children}
      </section>
    </main>
  );
}
