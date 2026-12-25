import Link from "next/link";
import type { ReactNode } from "react";

import { lessonHref, lessons, type LessonId } from "../lib/lessons";
import { Chapter } from "./lab-page";

const link =
  "flex min-h-10 items-center rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

/** All lessons in their order. */
export function LessonList() {
  return (
    <nav aria-label="Lessons" id="lessons" className="scroll-mt-32 px-1 lg:scroll-mt-20">
      <ol className="grid gap-x-6 text-sm sm:grid-cols-2 lg:grid-cols-4">
        {lessons.map((lesson, index) => (
          <li key={lesson.id}>
            <Link href={lessonHref(lesson)} className={`${link} gap-2`}>
              <span className="w-5 text-right text-muted-foreground tabular-nums">{index + 1}</span>
              <span className="text-primary underline underline-offset-4">{lesson.title}</span>
            </Link>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** Where the visitor is in the course, and the way to the lessons beside it. */
export function LessonSteps({ id }: { id: LessonId }) {
  const index = lessons.findIndex((lesson) => lesson.id === id);
  const previous = lessons[index - 1];
  const next = lessons[index + 1];
  return (
    <nav
      aria-label={`From lesson ${index + 1}`}
      className="flex flex-wrap items-center justify-between gap-x-6 border-t border-border px-1 pt-2 text-sm"
    >
      {previous ? (
        <Link href={lessonHref(previous)} className={link}>
          ← {previous.title}
        </Link>
      ) : (
        <span />
      )}
      <Link href="/explain/#lessons" className={`${link} text-muted-foreground`}>
        Lesson {index + 1} of {lessons.length}
      </Link>
      {next ? (
        <Link
          href={lessonHref(next)}
          className={`${link} font-medium text-primary underline underline-offset-4`}
        >
          Next: {next.title} →
        </Link>
      ) : (
        <Link
          href="/scenarios/"
          className={`${link} font-medium text-primary underline underline-offset-4`}
        >
          See it in small games →
        </Link>
      )}
    </nav>
  );
}

export function Lesson(props: {
  id: LessonId;
  title: string;
  description: string;
  children: ReactNode;
}) {
  const number = lessons.findIndex((lesson) => lesson.id === props.id) + 1;
  return (
    <Chapter {...props} title={`${number}. ${props.title}`}>
      {props.children}
      <LessonSteps id={props.id} />
    </Chapter>
  );
}
