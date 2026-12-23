"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { FileField, FormError, SelectField } from "@/components/form";
import { buttonClass, Card, linkClass, Message, TableBox } from "@/components/ui";
import { type Columns, guessColumns, type RawTable, type RowProblem, sortRows } from "@/lib/student-list";
import type { ListComparison } from "@/server/services/students";
import { compare, readFile, saveList } from "../actions";

const PREVIEW_ROWS = 10;
const FAILED = "Something went wrong. Check your internet connection and try again.";
const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
const columnLetter = (index: number) =>
  (index >= 26 ? String.fromCharCode(64 + Math.floor(index / 26)) : "") + String.fromCharCode(65 + (index % 26));

export function StudentUpload({ semesterId }: { semesterId: string }) {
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
        <Link href={`/admin/s/${semesterId}/students`} className={linkClass}>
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
          <h2 className="text-base font-semibold">3. Save</h2>
          <ul className="list-disc space-y-1 pl-5">
            <li>{plural(comparison.added, "new student")} will be added.</li>
            <li>{plural(comparison.changed.length, "saved student")} will be changed.</li>
            <li>
              {plural(comparison.unchanged, "student")} {comparison.unchanged === 1 ? "is" : "are"} already saved and
              {comparison.unchanged === 1 ? " stays" : " stay"} the same.
            </li>
          </ul>
          <p className="text-muted">Students who are not in the file are never removed.</p>
          {comparison.changed.length > 0 && (
            <TableBox label="Students that will change">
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
                    <td>{row.studentId}</td>
                    <td>{row.before}</td>
                    <td>{row.after}</td>
                  </tr>
                ))}
              </tbody>
            </TableBox>
          )}
          <button
            type="button"
            disabled={busy}
            className={`${buttonClass} disabled:opacity-70`}
            onClick={() =>
              run(async () => {
                const result = await saveList(semesterId, list);
                if (result.error) return result.error;
                setSavedCount(list.length);
              })
            }
          >
            {busy ? "Saving…" : `Save ${plural(list.length, "student")}`}
          </button>
        </Card>
      )}
      <FormError message={error} />
    </div>
  );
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
      <TableBox label="Preview">
        <thead>
          <tr>
            <th scope="col">Student ID</th>
            <th scope="col">Name</th>
            <th scope="col">Section</th>
          </tr>
        </thead>
        <tbody>
          {students.slice(0, PREVIEW_ROWS).map((student) => (
            <tr key={student.studentId}>
              <td className="whitespace-nowrap">{student.studentId}</td>
              <td className="min-w-40">{student.name}</td>
              <td>{student.section}</td>
            </tr>
          ))}
        </tbody>
      </TableBox>
    </div>
  );
}
