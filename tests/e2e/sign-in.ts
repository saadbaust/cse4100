import type { Page } from "@playwright/test";

type Person = { sub: string; email: string; email_verified: boolean; name: string };

/** Plays Google's account page: it sends the browser back as the chosen person. */
export async function actAs(page: Page, person: Person) {
  await page.context().unroute("https://accounts.google.com/**");
  await page.context().route("https://accounts.google.com/**", async (route) => {
    const asked = new URL(route.request().url()).searchParams;
    const back = new URL(asked.get("redirect_uri")!);
    back.searchParams.set("code", Buffer.from(JSON.stringify(person)).toString("base64url"));
    back.searchParams.set("state", asked.get("state")!);
    await route.fulfill({ contentType: "text/html", body: `<script>location.replace(${JSON.stringify(back.href)})</script>` });
  });
}

export async function signIn(page: Page, person: Person, from = "/") {
  await actAs(page, person);
  await page.goto(from);
  await page.getByRole("button", { name: "Sign in with Google" }).click();
}
