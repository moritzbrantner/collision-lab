import { PageContent, PageDescription, PageHeader, PageTitle } from "@moritzbrantner/ui/shell";
import type { ReactNode } from "react";

export function LabPage(props: { title: string; description: ReactNode; children: ReactNode }) {
  return (
    <PageContent className="grid-cols-1">
      <PageHeader>
        <div className="grid gap-1">
          <PageTitle>{props.title}</PageTitle>
          <PageDescription>{props.description}</PageDescription>
        </div>
      </PageHeader>
      {props.children}
    </PageContent>
  );
}

/** A lesson with its heading. The id makes it linkable. */
export function Chapter(props: {
  id: string;
  title: string;
  description?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      id={props.id}
      aria-labelledby={`${props.id}-title`}
      className="grid scroll-mt-32 grid-cols-1 gap-4 lg:scroll-mt-20"
    >
      <div className="grid max-w-3xl gap-1.5 px-1">
        <h2 id={`${props.id}-title`} className="text-xl font-semibold">
          {props.title}
        </h2>
        {props.description ? (
          <p className="text-sm leading-6 text-muted-foreground">{props.description}</p>
        ) : null}
      </div>
      {props.children}
    </section>
  );
}

/** Explanations that belong to an experiment but are read after it. */
export function Notes(props: { items: readonly (readonly [title: string, text: string])[] }) {
  return (
    <div className="grid gap-x-8 gap-y-5 px-1 md:grid-cols-2 xl:grid-cols-3">
      {props.items.map(([title, text]) => (
        <section key={title} className="grid content-start gap-1.5 text-sm leading-6">
          <h3 className="font-medium">{title}</h3>
          <p className="text-muted-foreground">{text}</p>
        </section>
      ))}
    </div>
  );
}
