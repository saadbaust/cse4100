import { Details } from "@/components/details";
import { formatDateTime, formatDay } from "@/lib/dates";
import type { ChangeRequest } from "@/server/services/change-requests";

export function RequestDetails({ request }: { request: ChangeRequest }) {
  if (request.kind === "members") {
    return (
      <Details
        rows={[
          ["Add", request.add.join(", ")],
          ["Remove", request.remove.join(", ")],
          ["Asked on", formatDateTime(request.createdAt)],
        ]}
      />
    );
  }
  const { company } = request;
  return (
    <Details
      rows={[
        ["New company", company.companyName],
        ["Address", company.address],
        ["Website", company.website],
        ["Contact person", `${company.contactName}, ${company.contactDesignation}`],
        ["Email", company.contactEmail],
        ["Phone", company.contactPhone],
        ["Type of work", company.typeOfWork],
        ["Dates", `${formatDay(company.startsOn)} to ${formatDay(company.endsOn)}`],
        ["Asked on", formatDateTime(request.createdAt)],
      ]}
    />
  );
}
