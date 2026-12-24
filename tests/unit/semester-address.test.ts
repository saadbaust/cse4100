import { expect, it } from "vitest";
import { semesterAddress, semesterPath, settingsPath } from "@/lib/semester-address";

it("makes a short address from the name, and keeps the ID when that is not possible", () => {
  const id = "11111111-1111-4111-8111-111111111111";
  const address = (name: string) => semesterAddress({ id, name });
  expect(["Winter 2027", " WINTER--2027! ", "Été 2028 (Section A/B)"].map(address)).toEqual(["winter-2027", "winter-2027", "ete-2028-section-a-b"]);
  for (const name of ["শীত ২০২৭", "Winter ২০২৭", "!!!", ""]) expect(address(name)).toBe(id);
  // Nothing in a name can lead to another page.
  expect(semesterPath({ id, name: "../people?x=1#y" })).toBe("/admin/s/people-x-1-y");
  expect(settingsPath({ id, name: "Winter 2027" })).toBe("/admin/semesters/winter-2027");
});
