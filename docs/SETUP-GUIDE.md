# Setup guide

For the person who installs the app, and for admins at the start of a semester. A computer is easier than a phone.

## Install the app (once)

1. Import this repository in Vercel. You don't have to enter any variable.
2. Open the new website. It says that the database is missing, and shows how to connect Neon from the **Storage** tab.
3. Redeploy, and open `/setup` on the website.
4. Follow the wizard. It explains every step in Google Cloud and gives you the addresses to paste.
5. In Google Cloud, the status under **Audience** must say **In production**. Otherwise most people can't sign in, and Google Drive stops after 7 days.
6. Sign in. The first person becomes the super admin.
7. **Write down the recovery code.** It is shown only once. It repairs the Google login if the database password ever changes.
8. Finish the wizard. After that, `/setup` is closed for ever.

## Fill in the app (once)

All of this is under **Admin settings**.

1. **App details:** title, department, logo, banner, and the name and designation of the Head.
2. **Google Drive:** press **Connect**, tick the permission on Google's page, then press **Test the connection**.
3. **People:** add the course teachers with their designation and Google email. Give admin access to those who need it.

## Start a semester

1. **Semesters:** enter the name, the code for the leaders and the dates, and press **Create semester**. The email text is copied from the last semester.
2. Open it and assign the course teachers.
3. **Printed forms:** look at the three forms, and choose who signs the letter.
4. Go to **Semesters** at the top, open the semester, then **Students**, and upload the list. The app shows what is new and what changes before it saves.
5. Try it: register one team with another Gmail account, approve it, print one letter on the pad, then delete the team.
6. Give the code to the leaders.

## During the semester

- **Backup:** under **Admin settings**, **Backup**, a super admin downloads the database and all files. **Back up now** saves an Excel file for reading. Nothing is backed up by itself.
- **Limit per hour:** registration pauses when more teams arrive in an hour than allowed. Change the number in the semester settings.

## End of the semester

1. Under **Admin settings**, **Backup**, download the database and all files. **Back up now** also saves an Excel file for reading.
2. **Semesters**, then **Lock**. Everything can still be read, but nothing can be changed.
3. Delete a semester only when nobody needs it. Its Drive folder stays in Google's trash for 30 days.

## Move to another hosting

The new hosting needs Node.js 24 and PostgreSQL.

1. In the old app, open **Admin settings**, **Backup**, and download the database and all files. Keep them private.
2. Put the code from GitHub on the new hosting, with an empty database. Open the website and follow the setup, with the same Google account as before.
3. Connect Google Drive.
4. Open **Admin settings**, **Backup**, and restore the database from its zip. Read the red warning, wait ten seconds and confirm. Then sign in again.
5. On the same page, restore the files. The app puts back only what is not in the Drive.
6. Close the old website. Two apps must not use the same Google Drive at the same time.

**Go back to an earlier state:** the same page restores an older backup in the same app. Every change after that backup is lost. The current database is downloaded first, so keep that file.

## Rules

- Only ever use the main address of the website. Preview addresses don't work.
- Never put real names, lists, forms or passwords into this repository. It is public.
- Don't rename or move the folders that the app made in Google Drive.

## Repairs

| Problem | What to do |
|---|---|
| Sign-in says it needs a repair | The database password changed. Open `/recover`, enter the recovery code and the Google values. |
| Google Drive is not connected | **Admin settings**, **Google Drive**, **Connect** again with the same account. |
| Registration does not open | Check the dates, the switch "Registration", and that Google Drive is connected. |
