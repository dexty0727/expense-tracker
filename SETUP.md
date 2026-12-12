# SMS Expense Tracker: setup guide

The finished setup works like this:

- Every bank SMS on your **iPhone** goes to your own Google Sheet automatically.
- Bank alert emails in **Gmail** are added every hour, and past months can be imported once.
- You can see the expenses at **https://dexty0727.github.io/expense-tracker/** on your iPhone, your Android phone or a computer.

It takes about 15 minutes, once. Do Part 1 on a **computer**, and Parts 2–4 on your phones.

---

## Part 1: Google Sheet backend (computer, ~7 min)

Use the Google account whose **Gmail gets your bank alerts**.

1. Go to **https://sheets.new**. A blank sheet opens. Rename it **Expense Tracker** (top left).
2. Menu **Extensions → Apps Script**. A code editor opens in a new tab.
3. Delete everything in `Code.gs`. Then open
   **https://raw.githubusercontent.com/dexty0727/expense-tracker/main/apps-script/Code.gs**,
   select all (Ctrl+A), copy, and paste it into the editor. Press **Ctrl+S** to save.
4. *(Recommended: this gives the script **read-only** Gmail access instead of full access.)*
   Click **⚙ Project Settings** (left bar) and tick **“Show "appsscript.json" manifest file in editor”**.
   Go back to **Editor** (`< >` icon) and open `appsscript.json`. Replace its contents with
   **https://raw.githubusercontent.com/dexty0727/expense-tracker/main/apps-script/appsscript.json**, then save.
5. In the toolbar, pick the function **`setup`** from the dropdown and click **▶ Run**.
   - Click **Review permissions** and choose your account.
   - Google shows *“Google hasn’t verified this app”*. That's expected, because it's your own script.
     Click **Advanced → Go to Untitled project (unsafe) → Allow**.
6. The **Execution log** at the bottom shows `Your SECRET KEY is: xxxxxxxx…`. **Copy that key** and keep it private.
   (If you lose it, run the `showKey` function.)
7. Click **Deploy → New deployment**. Click the ⚙ next to “Select type” and choose **Web app**.
   - Description: `Expenses`
   - **Execute as: Me**
   - **Who has access: Anyone** (this is safe: every request still needs your secret key)
   - Click **Deploy**, and **Allow** again if asked.
   - **Copy the Web app URL.** It looks like `https://script.google.com/macros/s/AKfy…/exec`.

You now have two things: the **Web app URL** and the **secret key**.

> Your bank emails are checked automatically **every hour**. To load your **past months**, use the
> *Import history* button in the app (Settings), or run `importGmailHistory` here. It keeps working
> in the background until it's done, which can take 5–20 minutes for 6 months.

---

## Part 2: Dashboard on iPhone (~1 min)

1. In **Safari**, open **https://dexty0727.github.io/expense-tracker/**
2. Paste the **Web app URL** and the **secret key**, then tap **Connect**.
3. Tap the **Share** button, then **Add to Home Screen**, then **Add**. You now have an **Expenses** icon.

---

## Part 3: Send bank SMS automatically (iPhone, ~6 min)

You'll make **one shortcut** that sends a message to your sheet, and **a few automations** that run it when a bank SMS arrives.

### 3a. The shortcut “Log Bank SMS”
1. Open the **Shortcuts** app. On the **Shortcuts** tab, tap **＋**.
2. Tap the title at the top and rename it **Log Bank SMS**.
3. Tap **Add Action**, search **“Get Contents of URL”** and add it.
4. Tap **URL** and paste your **Web app URL**.
5. Tap the **›** arrow on the action to show more options:
   - **Method:** `POST`
   - **Request Body:** `JSON`
   - Tap **Add new field → Text** three times:
     | Key | Value |
     |---|---|
     | `key` | *your secret key* |
     | `action` | `sms` |
     | `text` | tap the value box, then choose **Shortcut Input** from the bar above the keyboard |
6. Tap **Done**.

### 3b. The automations (one per keyword)
1. Go to the **Automation** tab and tap **＋** (or **New Automation**).
2. Choose **Message**.
3. Tap **Message Contains**, type `debited`, and tap Done. Leave **Sender** empty.
4. Choose **Run Immediately** and turn **off** “Notify When Run”. Tap **Next**.
5. Choose **New Blank Automation**, then **Add Action**. Search **“Run Shortcut”** and add it.
6. Tap **Shortcut**, then choose **Log Bank SMS**.
7. Tap the **›** arrow. For **Input**, choose **Shortcut Input**, then tap it again and pick **Content**.
8. Tap **Done**.

Repeat 3b for these keywords so every bank format is caught:

| Keyword | Catches |
|---|---|
| `AED` | **UAE banks (most important).** Almost every Emirates NBD / ADCB / FAB / Mashreq / DIB / RAKBANK / Wio / Liv transaction SMS contains "AED" |
| `USD` *(optional)* | online purchases in dollars (Netflix, Apple, Amazon.com…) |
| `debited` | debit SMS, including Indian banks |
| `credited` | salary, refunds, money received |
| `Sent Rs` *(Indian accounts only)* | HDFC-style UPI payments |

Messages that aren't transactions (OTPs, offers, statements, personal texts) are **thrown away** by the script and never saved.
Anything that looks like money but can't be read lands in the app's **Review** tab, where you can add it with one tap.

**Test it:** the next bank SMS should show up in the app within a few seconds of arriving (tap ⟳).

---

## Part 4: See it on your Android phone (~1 min)

1. In the app on your iPhone, go to **Settings → Copy setup link for another phone**.
   Send that link **to yourself** (for example a WhatsApp chat with yourself, or email).
   It contains your secret key, so don't send it to anyone else.
2. On the Android phone, open the link in **Chrome**. It connects by itself.
3. Tap **⋮ → Add to Home screen** (or **Install app**).

(You can also open the site on Android and paste the URL and key by hand.)

Both phones show the same data, and category changes and budgets sync between them.

---

## Using the app

- **Overview:** spending this month vs the same days last month, a daily chart, categories with budgets, top merchants and a 6-month trend.
  Use ‹ › to change month. Tap the month name to jump back to the current month.
- **Tap any transaction** to fix its category. With *“Always use this category for …”* ticked, all past and future transactions from that merchant change too.
  You can also rename the merchant, add a note, or **leave it out of totals** (for example moving money between your own accounts).
- **＋ button:** add cash spends by hand, or tap **📋 Paste it instead** to paste a bank SMS that was missed (for example when your phone was offline). It is read just like an automatic one; set the time it arrived, and pasting the same SMS twice is detected.
- **Budgets:** Overview → *By category* → **Budgets**.
- **Export:** Settings → *This month* / *Everything* gives a CSV file that opens in Excel. Your full data is also always in the Google Sheet.
- **Credit card bills:** paying your card bill is left out of totals by default, so you don't count the same spending twice (each card purchase is already counted).

---

## Updating to a new version of the script

When the code is updated (for example to add a bank format):
1. Open your Google Sheet, then **Extensions → Apps Script**.
2. Replace everything in `Code.gs` with the latest
   **https://raw.githubusercontent.com/dexty0727/expense-tracker/main/apps-script/Code.gs** and press **Ctrl+S**.
3. Also replace `appsscript.json` with the latest one (it sets the Dubai time zone).
4. Click **Deploy → Manage deployments → ✏ (Edit) → Version: New version → Deploy**.
   Your Web app URL and secret key stay the same, so nothing changes on your phones.

---

## Troubleshooting

| Problem | Fix |
|---|---|
| “Could not connect” | Check the URL ends in `/exec`, the key has no spaces, and the deployment has **Who has access: Anyone**. |
| SMS not arriving | Open Shortcuts → Automation and make sure each one says **Run Immediately**. Tap *Log Bank SMS* → ⓘ → check the URL and key. |
| A bank’s SMS lands in Review | Add it from the Review tab. If it happens every time, send me a sample (with the numbers changed) and I’ll add that format. |
| Changed `Code.gs` later | Apps Script → **Deploy → Manage deployments → ✏ Edit → Version: New version → Deploy**. The URL stays the same. |
| Key leaked | Run `rotateKey` in Apps Script, then update the shortcut and reconnect the apps. |
| Spends in USD/EUR etc. | Shown in their own currency with an approximate value in your main currency (≈), and added to totals. Change the main currency in Settings. |
| Gmail missing a bank | In the Sheet's **Settings** tab, add a row: `gmailSenders` with the bank's email domain(s), for example `mybank.com`. |
