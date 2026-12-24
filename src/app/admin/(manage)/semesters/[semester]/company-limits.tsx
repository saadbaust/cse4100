import { ActionForm, Field } from "@/components/form";
import { centerCell, OneLine, serialCell, Sheet, StatusText } from "@/components/sheet";
import { Card } from "@/components/ui";
import type { listCompanyUse } from "@/server/services/full-companies";
import { markFull, openAgain } from "./actions";

type Props = { companies: Awaited<ReturnType<typeof listCompanyUse>>; semesterId: string; canEdit: boolean };

/** An admin decides which companies are full. The app never does it by itself. */
export function CompanyLimits({ companies, semesterId, canEdit }: Props) {
  return (
    <Card className="space-y-4">
      <h2 className="text-base font-semibold">Full companies</h2>
      <p className="max-w-3xl text-muted">
        Leaders see the full companies in a red box on the registration page, and the app refuses a form with such a company. Teams that are already
        registered stay as they are. Rejected teams are not counted.
      </p>
      {companies.length > 0 && (
        <Sheet label="Companies of this semester">
          <thead>
            <tr>
              {["SL", "Company", "Students", "Teams", "Status"].map((heading) => (
                <th key={heading} scope="col" className={["SL", "Students", "Teams"].includes(heading) ? "text-center" : undefined}>
                  {heading}
                </th>
              ))}
              {canEdit && (
                <th scope="col">
                  <span className="sr-only">Change</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {companies.map(({ name, fullId, students, teams }, index) => (
              <tr key={fullId ?? name}>
                <td className={serialCell}>{index + 1}</td>
                <td className="font-semibold">
                  <OneLine>{name}</OneLine>
                </td>
                <td className={centerCell}>{students}</td>
                <td className={centerCell}>{teams}</td>
                <td>{fullId ? <StatusText tone="error">Full</StatusText> : <StatusText tone="success">Open</StatusText>}</td>
                {canEdit && (
                  <td>
                    {fullId ? (
                      <ActionForm key="open" action={openAgain.bind(null, semesterId, fullId)} submit="Open again" label={`Open again: ${name}`} look="row" />
                    ) : (
                      <ActionForm key="full" action={markFull.bind(null, semesterId)} submit="Mark as full" label={`Mark as full: ${name}`} look="row">
                        <input type="hidden" name="name" value={name} />
                      </ActionForm>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </Sheet>
      )}
      {canEdit && (
        <ActionForm action={markFull.bind(null, semesterId)} submit="Add as full" clearAfterSaving look="quiet" inline>
          <Field label="Another company that is full" name="name" required maxLength={150} />
        </ActionForm>
      )}
    </Card>
  );
}
