import Link from "next/link";
import { ExampleWorkspace } from "@/components/ExampleWorkspace";
import { Logo } from "@/components/ui";
import { getDb } from "@/db";
import { isStudyId } from "@/lib/studies";
import { loadExampleEvaluations } from "@/server/evaluations";

export const dynamic = "force-dynamic";

export default async function ExamplePage({
  searchParams,
}: {
  searchParams: Promise<{ study?: string | string[] }>;
}) {
  const sp = await searchParams;
  const requested = typeof sp.study === "string" && isStudyId(sp.study) ? sp.study : null;
  const db = await getDb();
  const examples = await loadExampleEvaluations(db);

  if (examples.length === 0) {
    return (
      <main className="flex min-h-screen items-center justify-center px-4">
        <div className="w-full max-w-md rounded-xl border border-line bg-surface p-6">
          <div className="mb-4 flex items-center gap-2.5">
            <Logo />
            <h1 className="text-lg font-semibold">Medical LLM Physician Evaluation</h1>
          </div>
          <p className="mb-5 text-sm text-ink-2">No practice examples are currently available.</p>
          <Link
            href="/login"
            className="inline-flex h-10 items-center justify-center rounded-lg border border-accent bg-accent px-4 text-sm font-medium text-white hover:bg-accent-hover"
          >
            Sign in
          </Link>
        </div>
      </main>
    );
  }

  const initialStudy = requested && examples.some((e) => e.study === requested) ? requested : examples[0].study;
  return <ExampleWorkspace examples={examples} initialStudy={initialStudy} />;
}
