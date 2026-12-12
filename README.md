# AI Data Contradiction System

A local hackathon prototype for comparing published figures and reusing datasets. Upload structured CSV reports, compare claims, and inspect both source records when the values differ. The dataset registry checks for existing copies before download and records the analyst’s decision in an admin audit.

## Run the demo

Install [Node.js 24 LTS](https://nodejs.org/). On Windows, run `start_all.bat`, then open [the local app](http://127.0.0.1:5000). For a manual setup, run these commands from the repository root.

```sh
npm ci --prefix backend
npm ci --prefix frontend
npm run build --prefix frontend
DDAS_DEMO=1 npm run seed --prefix backend
DDAS_DEMO=1 npm start --prefix backend
```

In PowerShell, set `$env:DDAS_DEMO = '1'` before running the last two npm commands without the inline environment assignment. The demo keeps its files and SQLite database in `.ddas-demo/`. Re-running the seed preserves the audit and custom uploads. After installation, the demo can run offline.

## Three-minute walkthrough

1. Choose **Registry analyst**, then **Enter demo**. Select **Compare reports** with *City Water Bulletin* and *Regional Water Report* preselected.
2. Point to the Ward 12 conflict for 2025-Q2. The reports list **1,200** and **1,450** households served, with CSV record 2 shown for each. The same comparison shows one agreement and one unmatched claim on each side.
3. Open **Dataset registry**. Download *City Water Bulletin (archive copy)* and choose **Use existing copy** for *City Water Bulletin*. The identical SHA-256 match explains the recommendation.
4. Sign out and return as **Registry administrator** using the password printed by the server at launch. Open **Download audit** to show the requested dataset, selected copy and decision.

All fixture data is synthetic. [Hackathon slides](demo/Hackathon%20Presentation.pptx)

## Compare your own data

Register two UTF-8 CSV reports with this header. The order of the columns may vary.

```csv
subject,metric,period,value,unit
Ward 12,Households served,2025-Q2,1200,households
```

Each report supports up to 2,000 claims, 1 MiB and one value per subject, metric, period and unit. Use plain decimal numbers. The engine normalizes whitespace, case and Unicode compatibility forms, then compares matching keys with exact decimal precision. Record numbers include the header and count CSV records. Values without a matching key are shown in the unmatched counts. The prototype uses deterministic matching. PDF or web extraction, semantic equivalence, unit conversion and source verification are outside its current scope.

## How it runs

- **React and Vite** provide report comparison, file registration, duplicate decisions and the admin audit.
- **Express** validates inputs and handles sessions, comparison and downloads. Exact duplicate candidates use SHA-256. The fallback uses a 5% file-size window and normalized name similarity. The requested file is excluded from its own candidate list.
- **SQLite** stores the dataset catalog and audit through Node.js's built-in SQLite module. Uploads use server-selected filenames and download as attachments through the authenticated API.
- **Flask** is an optional local hash service. Install `python_service/requirements.txt` in a virtual environment, run `python python_service/app.py`, and set `PYTHON_HASH_SERVICE=http://127.0.0.1:5001` in `backend/.env`. Node hashes files locally if the service is unavailable.

For regular local operation, use `npm start --prefix backend` without `DDAS_DEMO`. The regular database and upload folder are separate from the demo. The server generates analyst and admin passwords per run unless you set them in `backend/.env`. See [the environment example](backend/.env.example). Sessions expire after eight hours or when the process restarts. This build binds to loopback and is designed for a local demo.

## Checks

```sh
npm test --prefix backend
npm run build --prefix frontend
npm audit --prefix backend
npm audit --prefix frontend
```

The integration test uses a temporary database and checks CSV evidence, auth and admin permissions, file delivery, duplicate checks and audit history.
