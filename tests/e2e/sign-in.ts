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

/** Passes browser uploads on to the fake Drive. */
export async function passUploads(page: Page, fakeGooglePort: number) {
  await page.context().route("https://www.googleapis.com/**", async (route) => {
    const { pathname, search } = new URL(route.request().url());
    await route.fulfill({ response: await route.fetch({ url: `http://127.0.0.1:${fakeGooglePort}${pathname}${search}` }) });
  });
}

/** Plays Google's permission page for Drive, or for the email account. */
export async function connectDrive(page: Page, fakeGooglePort: number, code = "drive-code") {
  await page.context().unroute("https://accounts.google.com/**");
  await page.context().route("https://accounts.google.com/**", async (route) => {
    const asked = new URL(route.request().url()).searchParams;
    const back = new URL(asked.get("redirect_uri")!);
    back.searchParams.set("state", asked.get("state")!);
    if (code) back.searchParams.set("code", code);
    else back.searchParams.set("error", "access_denied");
    await route.fulfill({ contentType: "text/html", body: `<script>location.replace(${JSON.stringify(back.href)})</script>` });
  });
  await passUploads(page, fakeGooglePort);
  await page.goto(code.startsWith("email-") ? "/admin/settings/email" : "/admin/settings/drive");
  await page.getByRole("button", { name: /^Connect/ }).click();
}
