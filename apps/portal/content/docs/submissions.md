---
title: Submissions
description: Viewing, filtering, status, spam, export, and email notifications.
icon: Inbox
---

Every filled-in form entry lands on the **Submissions** tab of the form workspace. This page covers viewing, filtering, status, spam, export, and email notifications.

## Viewing submissions

1. Open the form and click the **Submissions** tab.
2. Each row shows the date, status badge, and a preview of the first couple of fields.
3. Click **View** to open a submission's full detail page.

The detail page shows every submitted field (with the field's label), plus the metadata collected at submit time: timestamp, origin, referrer, user agent, and a hashed IP address.

## Filters

A single filter row sits at the top of the list:

- **All**: every active submission for the form.
- **New**: submissions you haven't reviewed yet.
- **Read**: submissions you've already looked at.
- **Archived**: older entries moved out of the active view.
- **Spam**: submissions flagged as spam.

The first four filters hide spam; **Spam** shows only spam. **All** also hides archived. Use the **Archived** filter when you want to see them. Filters are URL-addressable, so you can bookmark or share a filtered view.

## Status

Every submission has one of three statuses. Status is independent of the spam flag.

- **NEW**: the default when a submission arrives, until you open it.
- **READ**: anything you've opened or dealt with.
- **ARCHIVED**: older entries you want out of the default view.

Opening a submission marks it READ, however you got there. Change the status from the submission's detail page; **Mark as New** takes you back to the list, leaving it NEW.

The bell at the top of the page counts each form's NEW submissions that aren't spam, the same ones the forms list shows as "new". Opening, archiving or marking one as spam takes it out of the bell, and clicking a form in the bell shows its new submissions. **Clear all** in the bell marks every one READ.

When any NEW submissions are visible, a **Mark all as read** button appears next to Export. It flips every NEW submission on the form to READ in one click.

## Spam

A submission is flagged as spam automatically if a configured honeypot field has a value in the payload. Spam submissions are saved (so you can review them) but never trigger email notifications.

From the detail page, you can toggle the spam flag manually to correct a false positive or a false negative.

The spam flag does not delete anything. It's a filter, not a trash can.

## Exporting

Both export formats include **every submission** for the form, not just what your current filters show.

1. On the Submissions tab, click **Export**.
2. Choose **Export CSV** or **Export JSON**.
3. The file downloads as `<form-slug>-submissions-<date>.csv` or `.json`.

### CSV

One row per submission with these columns: `ID`, `Date` (ISO 8601), `Status`, `Is Spam`, one column per form field (using the internal key), `IP Hash`, `User Agent`, `Referrer`, `Origin`.

### JSON

An array of objects, each with:

```json
{
  "id": "...",
  "createdAt": "2026-04-18T14:30:00.000Z",
  "status": "NEW",
  "isSpam": false,
  "data": { "name": "...", "email": "..." },
  "meta": {
    "ipHash": "...",
    "userAgent": "...",
    "referrer": "...",
    "origin": "..."
  }
}
```

## Email notifications

Email notifications are configured per form under **Edit → Submission Settings → Email notifications**.

- Check **Email notifications** to turn them on. Your account email is added as the first recipient automatically.
- Add up to **5 recipients** total. Press Enter or click **Add** to add each one. Addresses are validated and de-duplicated.
- Remove a recipient with the trash icon next to it.
- Check **Include responses in the email** to put the submitted values in the email itself.

### What the email contains

Every notification includes the form name and the time the submission came in, with its time zone beside it (for example, "Nov 12, 2026, 4:20 PM PST"). The time is in your account's time zone, which you can change on the Account page. Recipients who can sign in to this account also get a link to the submission in the dashboard; recipients who don't have an account don't, since the link would only send them to a login screen.

With **Include responses in the email** checked, each notification also contains:

- Every field in form order, with its label and what the visitor entered. Fields left empty show as `(blank)`, so you can tell an unanswered question from a missing one.
- A **Reply-To** set to the visitor's address, when the form collects an email. Replying to the notification goes to the visitor, not to Canopy Forms.

This is the setting to use when a recipient needs the full response without signing in. Leave it off if you'd rather keep submitted data out of inboxes, and read responses in the dashboard instead.

Notifications go out right after a submission is saved. If one can't be delivered to our mail server, we keep trying for about two days. The submission is saved either way, and the visitor sees a normal success response.

### On a very busy day

Your account gets an email for each of its first 20 submissions in a day. After that, the rest of the day's arrive as one email the next day, saying how many came in to each form. They're all on the **Submissions** tab as they come in.

### When notifications aren't sent

- The submission is marked as spam.
- Email isn't enabled in the form's settings.
- The platform SMTP configuration is missing (use **Contact support** in the **?** menu if you expect emails and aren't getting them).

## Privacy and metadata

- IP addresses are never stored in plain text. They are hashed (SHA-256) before storage, so you can still identify repeated senders for abuse detection without retaining the raw IP.
- Referrer and user-agent come straight from the request headers and may be blank if the browser doesn't send them.
- Origin is the domain the submission came from. For hosted-page submissions, origin is `forms.canopyds.com`.

## Storage limits

The submit endpoints enforce a 64KB payload cap and rate limits (10 submissions per minute per IP on submit, 60 form-definition fetches per minute per IP on the embed). These apply before a submission is stored, so rejected requests never appear in the submissions list.
