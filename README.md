# Financial Calculator

[![Main branch tests and Render deployment](https://github.com/deva-bolisetti/financial_calculator/actions/workflows/dockerhub-publish.yml/badge.svg?branch=main&event=push)](https://github.com/deva-bolisetti/financial_calculator/actions/workflows/dockerhub-publish.yml)
[![Live app availability on Render](https://img.shields.io/website?url=https%3A%2F%2Ffinancial-calculator-xcbo.onrender.com%2Femi_calculator&label=Render&logo=render&logoColor=white&up_message=online&down_message=offline&up_color=00875a)](https://financial-calculator-xcbo.onrender.com/)

Six calculators for comparing loans, chit funds, deposits and investments in Indian rupees. Change an input to see the result, chart and payment breakdown update in your browser.

**[Open the live app ↗](https://financial-calculator-xcbo.onrender.com/)** · [Explore the calculators](#calculators) · [Run locally](#run-locally) · [Deployment](#deployment)

<p align="center">
  <a href="docs/screenshots/emi-desktop.png"><img src="docs/screenshots/emi-desktop.png" width="75%" alt="Desktop EMI calculator in dark mode showing a ₹21,247 monthly payment and the principal and interest breakdown"></a>
  <a href="docs/screenshots/chit-fund-mobile.png"><img src="docs/screenshots/chit-fund-mobile.png" width="23%" alt="Mobile chit fund calculator in light mode showing a ₹1,50,000 net payout after winning in month four"></a>
</p>

<p align="center"><em>EMI on desktop · Chit fund on mobile</em></p>

## Calculators

| Open a calculator | What you can explore |
| --- | --- |
| [Loan EMI](https://financial-calculator-xcbo.onrender.com/emi_calculator) | See each instalment split into principal and interest. Compare a shorter term with a lower EMI after a one-time, monthly or annual prepayment. |
| [Interest](https://financial-calculator-xcbo.onrender.com/interest_calculator) | Compare simple and compound interest for a duration or a pair of dates. Choose a compounding frequency and day-count basis. |
| [Interest rate](https://financial-calculator-xcbo.onrender.com/interest_rate_calculator) | Work backwards from EMIs or a lump sum. Include processing fees, adjust the last instalment and calculate XIRR using actual payment dates. |
| [Chit fund](https://financial-calculator-xcbo.onrender.com/chit_fund_calculator) | Enter fixed or variable contributions. For an early payout, exclude the winning month and compare borrowing rates with and without the time value of earlier payments. |
| [Fixed deposit (FD)](https://financial-calculator-xcbo.onrender.com/fd_calculator) | Estimate after-tax maturity, compare annual tax deductions with tax at maturity, account for TDS and check purchasing power after inflation. |
| [Systematic investment plan (SIP)](https://financial-calculator-xcbo.onrender.com/sip_calculator) | Increase contributions each year by a percentage or a fixed amount. Compare the projected balance with its value in today’s rupees. |

The app follows your device theme until you choose light or dark mode. On phones, schedules appear as labelled cards. You can type amounts beyond the slider range directly into the fields.

### Try a loan prepayment

Open the [EMI calculator](https://financial-calculator-xcbo.onrender.com/emi_calculator) with its default ₹10,00,000 loan at 10% for 60 months. Select **Make extra payments**, enter **₹1,00,000**, start at EMI **12** and leave **Repeat** set to **Once**.

| Strategy | Monthly EMI after month 12 | Loan ends | Interest saved |
| --- | ---: | ---: | ---: |
| No prepayment | ₹21,247 | Month 60 | — |
| Shorten the loan | ₹21,247 | Month 54 | ₹45,338 |
| Lower future EMIs | ₹18,711 | Month 60 | ₹21,740 |

Figures are rounded to the nearest rupee. The example assumes no prepayment fee. The final instalment may be smaller.

<details>
<summary><strong>How the calculators handle timing, tax and inflation</strong></summary>

- **EMI.** Payments fall at the end of each month. A prepayment reduces principal immediately after the scheduled EMI and is capped at the outstanding balance. The schedule retains full precision until display.
- **Interest.** Durations count each month as 1/12 of a year and additional weeks and days on a 365-day basis. Date ranges use the actual elapsed days over 365 or 360.
- **Loan rates.** The calculator converts cash flows to paise. APR uses proceeds after the processing fee, while the fee-free calculation uses the full principal. The nominal annual rate is 12 times the monthly rate. The effective annual rate compounds it.
- **Payment dates.** Leave dates blank for a regular schedule. Monthly dates follow the original anniversary, using the last day of shorter months when necessary. An irregular first EMI anchors later dates unless you override them. A lump-sum repayment date overrides the duration. Partial months use the interval between disbursement anniversaries. XIRR uses actual elapsed days over 365.
- **Pre-EMI interest.** The estimate applies the regular rate before fees to days beyond the first calendar month. Separate or custom interest is paid with the first instalment. Bundled interest is already included.
- **Chit funds.** With an early win, the optional time value calculation grows earlier payments to the winning month using an editable annual rate of 8% by default. Without an early win, contributions start each month and payout follows one month after the last contribution.
- **Fixed deposits.** Bank-style deposits compound complete periods and earn simple interest on the remainder. An opening date enables actual day counts for partial periods and daily compounding. Otherwise, each month counts as 1/12 of a year. Fractional compounding is also available.
- **Tax and TDS.** Tax applies to interest at maturity by default. Annual deductions reduce the balance reinvested each anniversary, with any partial year settled at maturity. Tax deducted at source (TDS) counts as a credit against estimated tax. The estimate excludes statutory eligibility, withholding thresholds and refund timing.
- **SIP.** Contributions begin immediately and repeat before maturity. Step-ups apply to the first scheduled contribution on or after each anniversary. Mutual fund projections use a constant compound annual growth rate (CAGR). The traditional method uses a nominal rate and the selected compounding frequency.
- **Inflation.** Value today discounts the maturity amount over the full term. Real gain subtracts each contribution discounted from its payment date. Real annual return divides the annual growth factor by the inflation factor and subtracts one. FD projections use after-tax maturity.

</details>

## Run locally

Install **Git** and **JDK 17**. The repository includes the Maven wrapper and compiled stylesheet. The first run needs internet access to download dependencies.

```sh
git clone https://github.com/deva-bolisetti/financial_calculator.git
cd financial_calculator
```

**macOS or Linux**

```sh
bash ./mvnw spring-boot:run
```

**Windows PowerShell**

```powershell
.\mvnw.cmd spring-boot:run
```

Open [localhost:8080](http://localhost:8080/). Stop the server with `Ctrl+C`.

### Frontend development

Spring Boot serves [Thymeleaf templates](src/main/resources/templates) and local assets. The [calculation functions](src/main/resources/static/js/estimates.js) run in the browser. To rebuild the Tailwind CSS and daisyUI styles, use **Node.js 22** and npm.

```sh
npm ci
npm run build
```

Edit [ui/suite.css](ui/suite.css) or the templates, rebuild and commit the [generated stylesheet](src/main/resources/static/css/suite.css) with your changes.

## Tests

| Check | Command |
| --- | --- |
| [Calculator regression tests](tests/calculators.test.mjs) | `npm test` |
| Spring Boot tests | `bash ./mvnw test` or `.\mvnw.cmd test` on Windows |
| [Desktop and mobile browser tests](tests/ui.py) | `python tests/ui.py` with the server running and `BASE_URL` set |

For browser tests, use a second terminal in the project directory with **Python 3.12** and a virtual environment. Install Playwright and Chromium once.

```sh
python -m pip install playwright==1.66.0
python -m playwright install chromium
```

**macOS or Linux**

```sh
BASE_URL=http://127.0.0.1:8080 python tests/ui.py
```

**Windows PowerShell**

```powershell
$env:BASE_URL = "http://127.0.0.1:8080"
python tests/ui.py
```

To save screenshots, set `SCREENSHOTS` to an existing directory outside the repository before running the browser tests.

## Deployment

[GitHub Actions](https://github.com/deva-bolisetti/financial_calculator/actions/workflows/dockerhub-publish.yml) runs the [deployment workflow](.github/workflows/dockerhub-publish.yml). Pull requests to `main` must pass the `test` check before merging. They run tests only.

1. A merge into `main` rebuilds the stylesheet, runs the calculator and Spring Boot tests, and checks the packaged app in Chromium at desktop and mobile widths.
2. After all checks pass, the deploy job builds a Docker image from the tested JAR and publishes it to Docker Hub with a unique release tag and `latest`.
3. Render deploys the specific release tag. The workflow waits for the [live release ID](https://financial-calculator-xcbo.onrender.com/release.txt) to match and checks the EMI page before reporting success.

<details>
<summary><strong>Maintainer setup and retries</strong></summary>

In **Settings → Environments**, create `production` and allow deployments only from the branch `main`. Leave required reviewers off to keep deployments automatic. Only the deploy job uses this environment, after the test job succeeds. The repository requires all actions to use full commit SHAs.

Store `DOCKERHUB_USERNAME`, `DOCKERHUB_TOKEN` and `RENDER_DEPLOY_HOOK_URL` under **production → Environment secrets**. Keep these names out of repository secrets so other jobs cannot inherit the credentials. The [Render deploy hook](https://render.com/docs/deploy-hooks) must belong to the service using the same Docker image repository. Update the secret if the hook rotates.

Production runs queue to avoid simultaneous deployments. If verification times out, check the Actions logs and Render deployment status before manually running the workflow again on `main`.

</details>
