# SchoolMap Africa submissions

The form now sends submissions to the deployed `submit-school` Supabase Edge
Function. The function stores each enquiry in `public.school_submissions` and
uploads logos/photos to the private `school-submissions` storage bucket.
It also creates a Supabase Auth account from the school's email and password;
the school can use those credentials at `login.html` to open `dashboard.html`.
Passwords are never written to the submissions table.
Photos are uploaded one at a time through the authenticated
`upload-school-file` function, so the form supports up to 100 photos with a
maximum of 20 MB per file without sending one huge request.

## Turn on email notifications

In the Supabase dashboard for the connected project, open **Edge Functions →
submit-school → Secrets** and add:

```text
RESEND_API_KEY=re_xxxxxxxxx
NOTIFICATION_EMAIL=penuelhimself@gmail.com
FROM_EMAIL=SchoolMap Africa <onboarding@resend.dev>
```

`RESEND_API_KEY` comes from Resend. Verify the sending domain in Resend before
using a `FROM_EMAIL` address on that domain. Until the key is added, enquiries
are still saved in the database, but no notification email can be sent.

The current notification recipient is `penuelhimself@gmail.com`, so the
SchoolMap team receives the enquiry rather than the applying school. The
dashboard currently displays the payment status; a Paystack checkout can be
connected there once the payment secret and final pricing rules are ready.

The private uploaded files can be opened from the submission record in
Supabase Storage. Notification emails include temporary signed links that
expire after seven days.
