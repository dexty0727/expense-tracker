# SMS Expense Tracker

An expense tracker for iPhone and Android, built on your bank SMS and Gmail alerts. It works with UAE banks (AED) and Indian banks (INR), and other currencies are converted approximately. Your data stays in **your own Google Sheet**.

- **Dashboard:** https://dexty0727.github.io/expense-tracker/ (try it with demo data, no setup needed)
- **Setup guide:** [SETUP.md](SETUP.md)
- **Backend code:** [apps-script/Code.gs](apps-script/Code.gs) (Google Apps Script)

How it works: an iPhone Shortcuts automation sends each bank SMS to a Google Apps Script web app.
The script reads the amount, merchant, account and category, removes duplicates, and saves the
transaction to your Google Sheet. It also scans Gmail hourly for bank alert emails. The dashboard
reads from the same sheet, so it works on any phone.

This repository holds no personal data. The dashboard keeps your Web app URL and key only in your
browser's local storage.
