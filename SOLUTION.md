# SOLUTION.md: Towers Inventory Service QA

## 1. Overview

**System under test:** a small Node.js (Express) towers inventory service backed by SQLite, with a single-page HTML UI.
**Scope:** negative and boundary testing of the REST API, UI flows, SQL verification of backend data, and automated regression checks with Playwright (TypeScript).
**Constraint followed:** the application code was not modified. Defects are reported, not fixed.


### Severity scale

- **Critical:** silent data loss or a security vulnerability
- **High:** core feature returns wrong results, or invalid data is persisted
- **Medium:** incorrect contract or status code, confusing behaviour
- **Low:** polish or edge-case handling

## 2. Defect summary

| ID | Title | Area | Severity | Automated test |
|---|---|---|---|---|
| D01 | Status filter ignored (returns all towers) | API | High | `status filter only returns matching towers` |
| D02 | `tallCount` counts every tower | API | High | `summary.tallCount equals towers taller than 100 m` |
| D03 | Unknown id returns 200 with `{}` | API | Medium | `GET unknown id returns 404` |
| D04 | Non-numeric id returns 200 with `{}` | API | Low | `GET non-numeric id returns 400 or 404` |
| D05 | Duplicate name returns 201 "created" with `id: 0` | API | Critical | `duplicate name is rejected with 409` |
| D06 | Missing or empty required fields return 201 with `id: 0` | API | High | `missing name...`, `empty body...` |
| D07 | Blank (whitespace-only or empty) name accepted | API | Medium | `whitespace-only name is rejected with 400` |
| D08 | Negative and zero height accepted | API | High | `negative height...`, `zero height...` |
| D09 | Non-numeric and fractional height stored in an INTEGER column | API | High | `non-numeric height...`, `fractional height...` |
| D10 | Invalid status value accepted | API | Medium | `invalid status value is rejected with 400` |
| D11 | Malformed JSON returns 500 instead of 400 | API | Medium | `malformed JSON returns 400, not 500` |
| D12 | Name uniqueness is case- and whitespace-sensitive | API | Low | None (observation) |
| D13 | "Sort by Height (desc)" sorts as text | UI | High | `"Sort by Height (desc)" sorts numerically` |
| D14 | UI always shows "Added", even on failure | UI | High | `duplicate create...`, `empty name...` |
| D15 | Stored XSS via tower name | UI | Critical | `tower name is rendered as text, not HTML (XSS)` |
| D16 | "Show Active Only" button shows inactive towers | UI | High | `"Show Active Only" hides inactive towers` |
| D17 | Filter and sort are lost after adding a tower | UI | Low | None (observation) |

## 3. Defect reports

### D01: Status filter ignored (returns all towers)

- **Area:** API
- **Severity:** High
- **Steps to reproduce:**
  1. Start the app with a fresh database.
  2. Send `GET /api/towers?status=active`.
  3. Send `GET /api/towers?status=bogus`.
- **Expected:** Step 2 returns only towers with `status = "active"` (Alpha, Gamma). Step 3 returns `[]`.
- **Actual:** Both requests return all three towers, including the inactive Beta.
- **Root cause (from the source):** the query is `WHERE status = ? OR 1=1`, which is always true.

### D02: `tallCount` counts every tower

- **Area:** API
- **Severity:** High
- **Steps to reproduce:**
  1. Send `GET /api/towers/summary` against the seed data.
  2. Compare `tallCount` with the number of towers taller than 100 m.
- **Expected:** `tallCount` is `1` (only Beta at 120 m; Gamma at exactly 100 m is not taller than 100).
- **Actual:** `tallCount` equals `total` (`3`).
- **Root cause:** `COUNT(height_m > 100)` counts every non-NULL value. The boolean expression yields `0` or `1`, both counted. It needs `SUM(CASE WHEN ... THEN 1 ELSE 0 END)` or `COUNT(*) ... WHERE`.

### D03: Unknown id returns 200 with `{}`

- **Area:** API
- **Severity:** Medium
- **Steps to reproduce:** Send `GET /api/towers/999999`.
- **Expected:** `404 Not Found` with an error body.
- **Actual:** `200 OK` with body `{}`. Clients cannot distinguish "not found" from a valid empty record.

### D04: Non-numeric id returns 200 with `{}`

- **Area:** API
- **Severity:** Low
- **Steps to reproduce:** Send `GET /api/towers/abc`, also `/api/towers/-1` and `/api/towers/1.5`.
- **Expected:** `400 Bad Request` for non-numeric ids, `404` for well-formed ids that do not exist.
- **Actual:** `200 OK` with `{}` for all of them.

### D05: Duplicate name returns 201 "created" with `id: 0`

- **Area:** API
- **Severity:** Critical (the client is told a record was created when nothing was saved)
- **Steps to reproduce:**
  1. Send `POST /api/towers` with body `{"name":"Alpha","height_m":50,"status":"active"}` (Alpha already exists).
- **Expected:** `409 Conflict` with an error message.
- **Actual:** `201 Created` with body `{"id":0,"note":"created"}`. No row is inserted (see SQL evidence).
- **Root cause:** the `catch` block treats every error, including `UNIQUE constraint failed`, as success.

### D06: Missing or empty required fields return 201 with `id: 0`

- **Area:** API
- **Severity:** High
- **Steps to reproduce:**
  1. `POST /api/towers` with body `{}`.
  2. `POST /api/towers` with body `{"height_m":50,"status":"active"}` (no name).
  3. `POST /api/towers` with body `{"name":"NoHeight"}` (no height).
- **Expected:** `400 Bad Request` listing the missing fields.
- **Actual:** `201 Created` with `{"id":0,"note":"created"}`. The insert fails (NOT NULL or bind error), is swallowed by the same `catch` as D05, and nothing is stored.

### D07: Blank name accepted

- **Area:** API
- **Severity:** Medium
- **Steps to reproduce:**
  1. `POST /api/towers` with `{"name":"   ","height_m":50,"status":"active"}`.
  2. `POST /api/towers` with `{"name":"","height_m":50,"status":"active"}`.
- **Expected:** `400 Bad Request`.
- **Actual:** `201 Created` with a real id; a tower with an empty or blank name is stored.

### D08: Negative and zero height accepted

- **Area:** API
- **Severity:** High
- **Steps to reproduce:** `POST /api/towers` with `{"name":"NegTower","height_m":-5,"status":"active"}`; repeat with `height_m: 0`.
- **Expected:** `400 Bad Request`. A tower height must be a positive number.
- **Actual:** `201 Created`; the invalid height is persisted and distorts `avgHeight` in the summary.

### D09: Non-numeric and fractional height stored in an INTEGER column

- **Area:** API
- **Severity:** High
- **Steps to reproduce:**
  1. `POST /api/towers` with `{"name":"TextHeight","height_m":"abc","status":"active"}`.
  2. `POST /api/towers` with `{"name":"FracHeight","height_m":100.5,"status":"active"}`.
  3. Also try a very large value such as `1e15`.
- **Expected:** `400 Bad Request` for non-integers (or a documented normalisation rule).
- **Actual:** `201 Created`. SQLite's type affinity permits text and floats, so the column ends up with mixed types, which breaks sorting, averaging and comparisons such as `height_m > 100`.

### D10: Invalid status accepted

- **Area:** API
- **Severity:** Medium
- **Steps to reproduce:** `POST /api/towers` with `{"name":"BadStatus","height_m":50,"status":"foo"}`.
- **Expected:** `400 Bad Request`; the UI offers only `active` and `inactive`.
- **Actual:** `201 Created`. The tower is stored with `status = "foo"`, so it is counted as neither active nor inactive in any report.

### D11: Malformed JSON returns 500 instead of 400

- **Area:** API
- **Severity:** Medium
- **Steps to reproduce:** `POST /api/towers` with header `Content-Type: application/json` and raw body `{bad json`.
- **Expected:** `400 Bad Request` (client error).
- **Actual:** `500` with `{"error":"server"}`, and a stack trace in the server console. Client errors are reported as server faults, which pollutes monitoring.

### D12: Name uniqueness is case- and whitespace-sensitive (observation)

- **Area:** API
- **Severity:** Low
- **Steps to reproduce:** Create `alpha`, `ALPHA` and `Alpha ` (trailing space) after the seed `Alpha`.
- **Expected:** Likely rejected as duplicates (to be confirmed with the product owner).
- **Actual:** All are accepted as distinct towers. There is also no maximum name length.
- **Note:** this depends on a business rule, so it is reported as an observation and not automated.

### D13: "Sort by Height (desc)" sorts as text

- **Area:** UI
- **Severity:** High
- **Steps to reproduce:**
  1. Open `http://localhost:3000`.
  2. Add a tower with height `9`.
  3. Click **Sort by Height (desc)**.
- **Expected:** Heights ordered `120, 100, 80, 9`.
- **Actual:** Heights ordered `9, 80, 120, 100` (text comparison via `localeCompare`; `"9"` sorts above `"80"`).

### D14: UI always shows "Added", even on failure

- **Area:** UI
- **Severity:** High
- **Steps to reproduce:**
  1. Open the UI, enter name `Alpha` (existing), height `50`, click **Create**.
  2. Repeat with an empty name.
- **Expected:** An error message that reflects the failure (409 / 400), and no success message.
- **Actual:** "Added" is shown in green in both cases. The code never checks `res.ok`, and the DevTools Network tab shows the underlying `201` with `id: 0` (D05, D06).

### D15: Stored XSS via tower name

- **Area:** UI
- **Severity:** Critical
- **Steps to reproduce:**
  1. In the Add Tower form, enter name `<img src=x onerror=alert(1)>`, height `10`, click **Create**.
  2. Observe the alert, then reload the page.
- **Expected:** The name is displayed as literal text and no script runs.
- **Actual:** The alert fires on creation and on every subsequent page load, for any user viewing the list. The name is inserted via `innerHTML` without escaping, and the API stores it without sanitising.

### D16: "Show Active Only" shows inactive towers

- **Area:** UI (symptom of D01)
- **Severity:** High
- **Steps to reproduce:** Open the UI and click **Show Active Only**.
- **Expected:** Only Alpha and Gamma are listed.
- **Actual:** Beta (inactive) is still listed. The request `/api/towers?status=active` is sent correctly (see Network tab); the server ignores it.

### D17: Filter and sort are lost after adding a tower (observation)

- **Area:** UI
- **Severity:** Low
- **Steps to reproduce:** Click **Show Active Only** or sort, then add a tower.
- **Expected:** The current view state is preserved, or the behaviour is documented.
- **Actual:** The table is reloaded unfiltered and in default order.
- **Note:** may be intended design; flagged for confirmation.

## 4. SQL verification (Task 3)

The database is `data.sqlite` in the project root, inspected with `<VS Code SQLite extension / sqlite3 CLI>`.

### 4.1 D02: `tallCount` calculation

**Query:**

```sql
SELECT
  COUNT(height_m > 100)                           AS buggy_tall_count,
  SUM(CASE WHEN height_m > 100 THEN 1 ELSE 0 END) AS correct_tall_count,
  COUNT(*)                                        AS total
FROM towers;
```

**Result (fresh seed data):**

| buggy_tall_count | correct_tall_count | total |
|---|---|---|
| 3 | 1 | 3 |

**Interpretation:** the first column matches what `/api/towers/summary` reports as `tallCount`. The second is the correct value. `COUNT(expr)` counts non-NULL values, and `height_m > 100` evaluates to `0` or `1`, never NULL, so every row is counted.

### 4.2 D05: duplicate create did not insert (the `201` was false)

**Query:**

```sql
SELECT name, COUNT(*) AS rows_with_name
FROM towers
WHERE name = 'Alpha'
GROUP BY name;
```

**Result after a duplicate `POST` for "Alpha":**

| name | rows_with_name |
|---|---|
| Alpha | 1 |


**Interpretation:** the API responded `201 Created`, but the table still has exactly one `Alpha`. The `UNIQUE` constraint rejected the insert and the server hid the failure.

### 4.3 D08 / D09 / D10: invalid data that was persisted

**Query:**

```sql
SELECT id, name, height_m, typeof(height_m) AS height_type, status
FROM towers
WHERE height_m <= 0
   OR typeof(height_m) <> 'integer'
   OR status NOT IN ('active', 'inactive');
```

**Result after running the negative tests:**

| id | name | height_m | height_type | status |
|---|---|---|---|---|
| `<n>` | NegTower | -5 | integer | active |
| `<n>` | TextHeight | abc | text | active |
| `<n>` | FracHeight | 100.5 | real | active |
| `<n>` | BadStatus | 50 | integer | foo |


## 5. Test automation (Task 2)

### Structure

```
tests/
  api/towers.api.spec.ts      # Playwright request-based API tests
  ui/towers.ui.spec.ts        # Browser end-to-end tests
  helpers/data.ts             # types, unique-name helper, defect marker
playwright.config.ts
scripts/reset-db.js           # deletes the SQLite files before each run
```

### Design decisions

1. **Tests assert correct behaviour, not current behaviour.** Each defect test describes what the app should do. That makes the tests valid regression checks once the bugs are fixed.
2. **Known-defect marker (`defect`).** By default, defect tests use `test.fail()`, so the suite is green today and turns red the moment a bug is fixed, signalling that the marker should be removed. Running `npm run test:strict` (`STRICT=1`) runs them as normal tests so every defect shows as a failure.
3. **Deterministic state.** `playwright.config.ts` starts the server through `webServer` after deleting the SQLite files, so every run starts from the same three seed towers. Workers are limited to one because all tests share one database.
4. **Isolation inside a run.** Test data uses unique names (`uniqueName()`), and expectations are derived from live API data (for example `tallCount` is compared against the list endpoint) instead of hard-coded counts.
5. **No fixed sleeps.** UI tests rely on Playwright's auto-waiting assertions. The XSS test sets a flag in the `onerror` handler instead of depending on `alert()` dialog timing.
6. **API and UI layers are both covered.** API tests use Playwright's `request` fixture (fast, precise status codes). UI tests cover the visible behaviour (sort, filter, success message, escaping) that API tests cannot see.

### Running

```bash
npm install
npx playwright install chromium
npm test                # green: known defects are marked as expected failures
npm run test:strict     # red: every defect is shown as a failure
npm run report          # open the HTML report
```

### Traceability

Each defect in section 2 lists the test that covers it. D12 and D17 are observations that need a product decision before they can be automated.

## 6. Trade-offs and limitations

- **`test.fail()` vs leaving tests red.** The marker keeps CI stable and still detects fixes, but it can hide a defect from someone who only glances at a green pipeline. The strict mode and the traceability table mitigate that. A team with a real bug tracker would link each marker to a ticket.
- **Shared database, single worker.** Simple and reliable, but slower than parallel execution. A database file per worker (via an environment variable for the DB path) would allow parallelism, but it requires changing the app, which was out of scope.
- **Expected status codes are assumptions.** The API has no specification. I used standard REST conventions (400 invalid input, 404 not found, 409 conflict). These should be confirmed with the service owners.
- **Chromium only.** Sufficient for an internal tool, and cheaper in CI. Adding Firefox and WebKit is a one-line config change.
- **Validation rules are inferred.** For example, positive integer heights and the two-value status list come from the UI and column types, not a written requirement.

## 7. Next steps with more time

- Add a JSON-schema contract check on all API responses
- Add a per-test database or transaction rollback strategy to allow parallel runs
- Add accessibility checks (axe-core) on the UI
- Add boundary-value tests for extremely long names and very large heights
- Link each `defect` marker to a ticket ID and fail CI if a ticket is closed but the marker remains

## 8. CI (Task 4)

`.github/workflows/tests.yml` runs on every push and pull request: install dependencies, install Chromium, run `npm test`, and upload the Playwright HTML report as an artifact (always, including on failure).

Pipeline run: `<link to your GitHub Actions run>`
