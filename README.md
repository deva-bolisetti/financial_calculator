# financial_calculator

## Calculator UI

Spring Boot serves the compiled daisyUI stylesheet locally. Java 17 and the Maven wrapper are sufficient to run the app. The UI follows the device theme until the user chooses a theme in the navigation bar.

For frontend changes, run `npm ci` and `npm run build` from the project root. Edit `ui/suite.css` and the Thymeleaf templates, then include the regenerated `src/main/resources/static/css/suite.css` with the change. The design uses the daisyUI Corporate and Night themes with custom colour tokens.

## Checks

- `npm test` runs the JavaScript calculation tests.
- `./mvnw test` runs the Spring Boot tests.
- The browser checks require Python Playwright and Chromium. Run `python -m pip install playwright` and `python -m playwright install chromium` once. Start the app with `./mvnw spring-boot:run`, set `BASE_URL` to `http://127.0.0.1:8080` and run `python tests/ui.py`. Optionally set `SCREENSHOTS` to a directory outside the repository to save desktop and mobile captures.

All six calculators update in the browser. Slider bounds are shortcuts. Enter an amount directly for values beyond the slider range. Sample inputs are illustrative.

## Calculation assumptions

- SIP contributions start at the beginning of the term and repeat while the contribution date precedes maturity. Mutual fund projections use a constant effective annual growth rate (CAGR). Traditional SIPs use a nominal rate and the chosen compounding frequency.
- Interest durations use whole years, months divided by 12 and extra days divided by 365. Date ranges use actual elapsed days over the selected 365 or 360 basis.
- Bank-style deposits compound completed periods. Remaining days earn simple interest on the accumulated balance using actual days over 365 when an opening date is provided. Without one, remaining months use months divided by 12. Daily compounding uses actual days when available. Fractional compounding retains the original formula. Tax is deducted at maturity by default. The annual option deducts it from interest on each anniversary and at the end of any partial year, reducing the amount reinvested.
- Loan inputs are converted to integer paise. APR uses net proceeds after the processing fee. The fee-excluding calculation uses the full principal. The nominal result is the monthly rate multiplied by 12. The effective annual rate compounds that monthly rate.
- Leave loan dates blank for a regular schedule. Calendar anniversaries are anchored to disbursement, clamping to the last available day of short months. An irregular first EMI anchors later dates unless you override them. For lump sums, the specified repayment date overrides the duration. Monthly rates interpolate partial months between disbursement anniversaries. XIRR solves the same cash flows using actual elapsed days over 365.
- Estimated pre-EMI interest applies only to days beyond the first calendar month, using the regular repayment rate before fees. Separate or custom interest is assumed paid with the first instalment. Bundled interest is already in the instalments. Use the actual charge when lender rules differ.

## Schedules and optional adjustments

- The EMI schedule assumes end-of-month instalments. An optional one-time, monthly or annual prepayment is applied to principal immediately after the selected EMI, capped at the outstanding balance. Choose to retain the EMI and finish early or recalculate the EMI over the remaining term. Savings compare against the original loan without fees. Calculations retain precision until display.
- The FD tax rate is an estimate on interest only. The optional TDS rate applies to the same interest and shows a credit against the estimated tax. Withholding does not reduce the balance a second time. This model does not determine eligibility, statutory thresholds or the timing of an actual refund.
- SIP step-ups apply on each anniversary before the next scheduled contribution. A percentage increase compounds each year, while a fixed increase adds the same rupee amount per payment each year. No additional contributions are created.
- Inflation is an effective annual assumption. Value today discounts maturity by the full term. Real gain subtracts the present value of each actual contribution, discounted from its own payment date. Real annual return divides the annual growth factor by the inflation factor and subtracts one. Deposit figures use after-tax maturity.

## Production deployment

Pushing to `main` starts [Test and deploy calculator to Render](.github/workflows/dockerhub-publish.yml). You can also run the workflow manually on `main`. Production runs queue so they do not publish concurrently.

Pull requests targeting `main` run the test job only. Publishing and Render deployment run exclusively on `main`.

The test job rebuilds the stylesheet and runs the calculator, Spring Boot and Chromium desktop and mobile tests. If a check fails, the deploy job is skipped. The deploy job packages the tested JAR, pushes both a versioned image and `latest` to Docker Hub and requests that specific version from Render. It checks the public release ID and EMI page before reporting success.

The repository uses three GitHub Actions secrets, `DOCKERHUB_USERNAME`, `DOCKERHUB_TOKEN` and `RENDER_DEPLOY_HOOK_URL`. Keep the [Render deploy hook](https://render.com/docs/deploy-hooks) private. If you rotate it, update the GitHub secret. To retry after a failure, run the workflow on the current `main` branch. Check the Actions logs and Render deployment status before retrying a timeout.
