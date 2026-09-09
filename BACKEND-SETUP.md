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
SchoolMap team receives the enquiry rather than the applying school.

## Enable Paystack payments

The signup flow calculates the package price on the server, opens a hosted
Paystack checkout, and verifies the transaction before marking the submission
as paid. Deploy these Edge Functions:

```text
initialize-payment
verify-payment
paystack-webhook
```

Add these secrets under **Edge Functions → Secrets**:

```text
PAYSTACK_SECRET_KEY=sk_live_xxxxxxxxx
PAYSTACK_CALLBACK_URL=https://sma.edubuildafrica.com/payment.html
```

Use the live secret key only after completing Paystack activation. Current
server-side prices are Starter promo GHS 700, Standard GHS 2,000, Premium GHS
5,000, plus GHS 800 for school video footage. Amounts are verified again with
Paystack before `payment_status` changes to `paid`.

In the Paystack dashboard, set the webhook URL to:

```text
https://rpxsueswlokpqvocntvb.supabase.co/functions/v1/paystack-webhook
```

Paystack signs webhook requests, and the function validates that signature and
the expected transaction amount before updating the submission.

The private uploaded files can be opened from the submission record in
Supabase Storage. Notification emails include temporary signed links that
expire after seven days.
