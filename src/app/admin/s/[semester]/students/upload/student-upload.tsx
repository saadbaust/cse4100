"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { FileField } from "@/components/file-field";
import { FormError, SelectField } from "@/components/form";
import { codeText, serialCell, Sheet, tints } from "@/components/sheet";
import { buttonClass, Card, linkClass, Message } from "@/components/ui";
import { type Columns, guessColumns, type RawTable, type RowProblem, sortRows } from "@/lib/student-list";
import type { ListComparison } from "@/server/services/students";
import { compare, readFile, saveList } from "../actions";

const PREVIEW_ROWS = 10;
const FAILED = "Something went wrong. Check your internet connection and try again.";
const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
const columnLetter = (index: number) =>
  (index >= 26 ? String.fromCharCode(64 + Math.floor(index / 26)) : "") + String.fromCharCode(65 + (index % 26));

export function StudentUpload({ semesterId, path }: { semesterId: string; path: string }) {
  const [table, setTable] = useState<RawTable>();
  const [columns, setColumns] = useState<Columns>();
  const [comparison, setComparison] = useState<ListComparison>();
  const [error, setError] = useState<string>();
  const [savedCount, setSavedCount] = useState<number>();
  const [busy, startTransition] = useTransition();

  const mapped = columns && columns.studentId !== null && columns.name !== null;
  const checked = useMemo(() => (table && columns && mapped ? sortRows(table, columns) : undefined), [table, columns, mapped]);
  const list = checked?.students.map((student) => ({ ...student, section: student.section ?? "" }));

  function run(work: () => Promise<string | undefined>) {
    setError(undefined);
    startTransition(async () => setError(await work().catch(() => FAILED)));
  }

  function chooseColumns(next: Columns) {
    setColumns(next);
    setComparison(undefined);
  }

  if (savedCount !== undefined) {
    return (
      <div role="status" className="space-y-3">
        <Message tone="success">{plural(savedCount, "student")} saved.</Message>
        <Link href={`${path}/students`} className={linkClass}>
          See the student list
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <Card>
        <h2 className="mb-3 text-base font-semibold">1. Choose the file</h2>
        <form
          className="space-y-4"
          method="post"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            setTable(undefined);
            setComparison(undefined);
            run(async () => {
              const result = await readFile(semesterId, form);
              if ("error" in result) return result.error;
              setTable(result.table);
              setColumns(guessColumns(result.table));
            });
          }}
        >
          <FileField label="Student list" name="file" accept=".xlsx,.csv" hint="Only the first sheet is read. At most 2 MB." maxMegabytes={2} />
          <button type="submit" disabled={busy} className={`${buttonClass} disabled:opacity-70`}>
            {busy && !table ? "Reading…" : "Read the file"}
          </button>
        </form>
      </Card>

      {table && columns && (
        <Card className="space-y-4">
          <h2 className="text-base font-semibold">2. Check the columns</h2>
          <ColumnChoice table={table} columns={columns} onChange={chooseColumns} />
          {!mapped && <Message tone="warning">Choose the columns that hold the student ID and the name.</Message>}
          {checked && (
            <>
              <Problems problems={checked.problems} />
              <Preview students={checked.students} />
            </>
          )}
          {list && list.length > 0 && !comparison && (
            <button
              type="button"
              disabled={busy}
              className={`${buttonClass} disabled:opacity-70`}
              onClick={() =>
                run(async () => {
                  const result = await compare(semesterId, list);
                  if ("error" in result) return result.error;
                  setComparison(result);
                })
              }
            >
              {busy ? "Comparing…" : "Continue"}
            </button>
          )}
        </Card>
      )}

      {comparison && list && (
        <Card className="space-y-4">
          <h2 className="text-base font-semibold">3. Look at the changes, then save</h2>
          <ul className="list-disc space-y-1 pl-5">
            <li>{plural(comparison.added.length, "new student")} will be added.</li>
            <li>{plural(comparison.changed.length, "saved student")} will be updated.</li>
            <li>
              {plural(comparison.unchanged, "student")} {comparison.unchanged === 1 ? "is" : "are"} already saved and will not be touched.
            </li>
          </ul>
          <p className="text-muted">Nothing is saved yet. Students who are not in the file are never removed, and groups stay as they are.</p>
          {comparison.changed.length > 0 && (
            <Sheet label="Students that will be updated">
              <thead>
                <tr>
                  <th scope="col">Student ID</th>
                  <th scope="col">Now</th>
                  <th scope="col">After saving</th>
                </tr>
              </thead>
              <tbody>
                {comparison.changed.map((row) => (
                  <tr key={row.studentId}>
                    <td className={codeText}>{row.studentId}</td>
                    <td className={tints.red}>{row.before}</td>
                    <td className={`${tints.green} font-bold`}>{row.after}</td>
                  </tr>
                ))}
              </tbody>
            </Sheet>
          )}
          {comparison.added.length > 0 && (
            <details>
              <summary className={`${linkClass} cursor-pointer`}>Show the new students</summary>
              <ul className="mt-2 max-h-80 overflow-y-auto">
                {comparison.added.map((row) => (
                  <li key={row.studentId}>
                    <span className="font-medium">{row.studentId}</span> {row.name}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {comparison.added.length + comparison.changed.length === 0 ? (
            <Message tone="success">Everything in this file is already saved.</Message>
          ) : (
          <button
            type="button"
            disabled={busy}
            className={`${buttonClass} disabled:opacity-70`}
            onClick={() =>
              run(async () => {
                const result = await saveList(semesterId, list);
                if (result.error) return result.error;
                setSavedCount(comparison.added.length + comparison.changed.length);
              })
            }
          >
            {busy ? "Saving…" : saveText(comparison)}
          </button>
          )}
        </Card>
      )}
      <FormError message={error} />
    </div>
  );
}

/** Such as "Add 3 and update 2". */
function saveText({ added, changed }: ListComparison) {
  const parts = [added.length > 0 && `add ${added.length}`, changed.length > 0 && `update ${changed.length}`].filter(Boolean).join(" and ");
  return parts.charAt(0).toUpperCase() + parts.slice(1);
}

function ColumnChoice({ table, columns, onChange }: { table: RawTable; columns: Columns; onChange: (columns: Columns) => void }) {
  const width = Math.max(...table.map((row) => row.length));
  const options = [
    { value: "", label: "Not in the file" },
    ...Array.from({ length: width }, (_, index) => {
      const title = table[columns.headerRow]?.[index]?.trim();
      return { value: index, label: `${columnLetter(index)}${title ? `: ${title.slice(0, 40)}` : ""}` };
    }),
  ];
  const select = (key: "studentId" | "name" | "section", label: string) => (
    <SelectField
      label={label}
      options={options}
      value={columns[key] ?? ""}
      onChange={({ target }) => onChange({ ...columns, [key]: target.value === "" ? null : Number(target.value) })}
    />
  );
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <SelectField
        label="Row with the column titles"
        value={columns.headerRow}
        options={table.slice(0, 20).map((row, index) => ({
          value: index,
          label: `Row ${index + 1}: ${row.filter((cell) => cell.trim()).join(", ").slice(0, 50) || "empty"}`,
        }))}
        onChange={({ target }) => onChange({ ...columns, headerRow: Number(target.value) })}
      />
      {select("studentId", "Student ID")}
      {select("name", "Name")}
      {select("section", "Section (optional)")}
    </div>
  );
}

function Problems({ problems }: { problems: RowProblem[] }) {
  const errors = problems.filter(({ kind }) => kind === "error").length;
  if (problems.length === 0) return <Message tone="success">No errors or repeated students were found.</Message>;
  return (
    <div className="space-y-2">
      <Message tone="warning">
        {errors > 0 && `${plural(errors, "row")} can't be saved. Correct the file and read it again, or continue without them. `}
        {problems.length > errors && `${plural(problems.length - errors, "row")} repeated.`}
      </Message>
      <ul className="max-h-60 list-disc space-y-1 overflow-y-auto pl-5" tabIndex={0} aria-label="Problems in the file">
        {problems.map(({ row, text }) => (
          <li key={row}>
            Row {row}: {text}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Preview({ students }: { students: { studentId: string; name: string; section: string | null }[] }) {
  if (students.length === 0) return <Message tone="warning">No row can be used. Check the columns above.</Message>;
  return (
    <div className="space-y-2">
      <h3 className="font-semibold">
        {plural(students.length, "student")} found
        {students.length > PREVIEW_ROWS && `. The first ${PREVIEW_ROWS} are:`}
      </h3>
      <Sheet label="Preview">
        <thead>
          <tr>
            <th scope="col" className="text-center">SL</th>
            <th scope="col">Student ID</th>
            <th scope="col">Name</th>
            <th scope="col">Section</th>
          </tr>
        </thead>
        <tbody>
          {students.slice(0, PREVIEW_ROWS).map((student, index) => (
            <tr key={student.studentId}>
              <td className={serialCell}>{index + 1}</td>
              <td className={codeText}>{student.studentId}</td>
              <td className="min-w-40">{student.name}</td>
              <td>{student.section}</td>
            </tr>
          ))}
        </tbody>
      </Sheet>
    </div>
  );
}
