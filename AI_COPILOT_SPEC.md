# INTERVIEWIQ AI Copilot — Product and Technical Specification

## Product intent

INTERVIEWIQ should include a conversational AI Copilot as a first-class interface for students, placement staff, placement heads, and college administrators. A user should be able to ask a question in plain English and receive a clear answer, a structured table or chart, a report summary, or an authorized action such as preparing an Excel workbook and emailing it.

The Copilot is an interface to the college's interview records and assessment insights. It is not a free-form database administrator and must not generate or execute arbitrary SQL.

## Role-aware experience

The same Copilot entry point is available in the Student Portal and Placement Workspace. The signed-in user's role determines which tools can be called and which records can be retrieved.

| Current role | Allowed scope | Example tasks |
|---|---|---|
| student | The signed-in student's own sessions, transcripts and reports | Summarize my last HR interview; explain my Domain assessment; show my improvement areas; suggest what to practice next |
| placement_staff | Only students and batches visible through the existing assignment and row-level-security rules | Summarize my assigned batch; identify common competency gaps; prepare a permitted batch report |
| placement_head | The college scope permitted by the college membership | Compare HR and Domain outcomes; summarize specialization trends; prepare the monthly placement-readiness report |
| college_admin | The college scope permitted by the college membership | College-level interview activity and assessment analysis; batch/specialization summaries; authorized report delivery |

If one account belongs to more than one college, the application must ask for an explicit institution selection before executing any college-scoped query. The Copilot must never combine colleges accidentally.

## Natural-language capabilities

### Student examples
- Summarize my latest HR interview.
- What were my strongest and weakest competencies?
- Compare my latest HR and Domain reports.
- Show the evidence behind my communication-clarity score.
- What should I practice before my next interview?
- Prepare a personal progress summary.

### Placement-team examples
- Show the highest-scoring students in Finance for this batch.
- Compare HR and Domain assessment averages for this batch.
- Which competencies have the largest improvement gaps?
- List completed interviews that still need assessment reports.
- Summarize the last 30 days of practice activity.
- Prepare a batch-level report for the Placement Head.

### Placement Head / college-admin examples
- Give me the college interview activity summary for December.
- Compare specializations and batches using available assessment evidence.
- Which students have multiple completed practice reports?
- Identify groups with low report coverage or incomplete assessments.
- Prepare a college-level placement-readiness summary.
- Email the approved report to an authorized college recipient.

All analysis must state the date range, record counts, scope, and important data limitations. An empty result must be described as no available records, not inferred poor performance.

## Architecture: LLM interprets; application tools retrieve and act

1. Authenticate the user on the server for every chat request.
2. Load the user's active college membership, role, staff assignments, and permitted scope.
3. Send the user message and a role-specific tool catalogue to the OpenAI Responses API.
4. Let the model select from a small, explicitly declared set of application tools.
5. Validate every tool argument on the server and re-check authorization before accessing data.
6. Execute parameterized Supabase queries or reviewed database RPCs. Do not accept model-generated SQL, table names, arbitrary filters, or raw database commands.
7. Return only the minimum required result fields to the model.
8. Have the model explain the result and render tables, charts, summaries, or action previews in the chat UI.
9. Persist the thread and tool/action audit metadata with college and user scope, according to the retention policy.

Potential read-only tools:
- `get_my_interview_history`
- `summarize_my_assessment`
- `get_placement_overview`
- `get_interview_activity`
- `get_competency_gaps`
- `compare_interview_tracks`
- `compare_specializations`
- `compare_batches`
- `rank_students_by_defined_metric`
- `list_completed_sessions_without_reports`

The model may ask clarifying questions when a date range, batch, specialization, metric, or report scope is ambiguous. It must not silently guess.

## Ranking and analytical integrity

- Student rankings are calculated by deterministic, reviewed database logic, not invented by the LLM.
- Display the ranking metric, date range, number of included reports, and minimum-evidence rule.
- Define how multiple HR/Domain reports per student are treated (for example, latest report per track or an explicitly labeled average). Do not switch methods silently.
- Exclude or clearly label students without sufficient assessment evidence; do not treat missing reports as zero.
- Break ties deterministically and label ties.
- Treat scores as practice indicators only. The Copilot must not make hiring, employability, admissions, or other consequential decisions.
- Do not score accent, gender, age, disability, ethnicity, socioeconomic background, or other irrelevant characteristics.
- Distinguish factual database values from model-generated summaries and recommendations. Recommendations must point back to the underlying evidence where possible.

## Excel workbook generation

The user may ask the Copilot to prepare an Excel report. The backend should generate a real `.xlsx` workbook from a frozen, authorized data snapshot. The model should not invent or calculate the underlying metrics.

Suggested workbook sheets (include only those relevant to the user's authorized scope):
1. **Executive Summary** — report title, institution, period, included record counts, key metrics, and data limitations.
2. **Student Performance** — authorized student-level summary with clearly defined metrics and evidence coverage.
3. **Competency Analysis** — averages, distributions, sample sizes, and gaps by HR/Domain competency.
4. **Track Comparison** — HR vs Domain and specialization/industry comparisons where the samples support comparison.
5. **Batch Analysis** — batch-level summaries for staff/placement roles with the corresponding access.
6. **Interview Register** — interview type, date, completion status, specialization/industry, report status and score where authorized.
7. **Definitions & Methodology** — score definitions, cohort/date filters, ranking method, exclusions and caveats.

The workbook should include filters, frozen headers, sensible number/date formats, formulas or charts where useful, and a generation timestamp. It should clearly flag small sample sizes and missing data. Do not include transcripts or sensitive personal details by default; add them only for an explicitly authorized and justified purpose.

## Email reporting and delivery

Support two modes:
- **On-demand:** the user requests a report, sees a preview of its scope and recipient, confirms, and then the application sends the email with the generated workbook attached.
- **Scheduled digest:** a college-configured weekly or monthly summary is generated and sent to approved institutional recipients.

Requirements:
- Use a transactional email provider configured with verified sender-domain DNS. No email provider or sender identity is currently configured in the repository.
- Recipient addresses must come from a verified institutional recipient list or be explicitly confirmed against the user's authority. The LLM must not invent or freely choose recipients.
- Show the report title, institution, date range, record count, attachment name, and recipient before sending.
- Require an explicit confirmation for sending, exporting student-level data, or sending to external recipients.
- Log who requested the report, who approved it, recipient, scope, file identifier, delivery status and timestamp.
- Encrypt generated files at rest, use short-lived download links where applicable, and define attachment retention/deletion.
- Prevent duplicate or runaway sends and apply file-size, row-count and rate limits.

Scheduled digests require a reliable scheduler or managed job runner. A normal browser session must not be responsible for scheduled delivery. Hosting and scheduler compatibility must be confirmed before enabling this in production.

## Chat UI

- Persistent **Ask INTERVIEWIQ** panel or page in both Student Portal and Placement Workspace.
- Conversation history scoped to the signed-in user and current college.
- Role-appropriate starter prompts and contextual suggestions.
- Streaming responses, clear loading/error states, retry, and stop.
- Structured result cards/tables/charts; export and email actions appear only when authorized.
- Report preview and recipient confirmation before any send.
- Clear indication of source scope and date range for every analytical answer.
- The AI should say when the data is insufficient or unavailable rather than fabricate an answer.

## Privacy, security, and audit

- Enforce Supabase RLS and role/batch authorization for every underlying read; UI hiding is not access control.
- The language model must not receive data the user is not authorized to see.
- No arbitrary SQL execution or arbitrary database tools.
- Protect against prompt injection in transcripts and user-entered content; stored transcripts are data, never system instructions.
- Validate tool arguments against strict schemas and apply result limits/pagination.
- Record an audit event for exports and email delivery.
- Establish chat-history and export retention/deletion rules with the college before production.
- Do not use the Copilot output as the sole basis for hiring or other consequential decisions.

## Delivery sequence

### Phase 1 — Read-only Copilot MVP
- Authenticated chat UI in the Student Portal and Placement Workspace.
- Student self-report summaries and evidence-based improvement explanations.
- Placement-team overview, activity, competency gaps, track comparisons and authorized ranking queries.
- Role/batch/college scope checks; deterministic metric definitions; no export or email side effects.
- Store conversation history and a minimal audit trail.

### Phase 2 — Excel reporting
- Generate authorized `.xlsx` workbooks from server-side data snapshots.
- Preview report scope and workbook contents before download.
- Include methodology, sample sizes, and limitations.

### Phase 3 — Email and scheduled digests
- Configure verified sender domain and transactional provider.
- On-demand emails with explicit confirmation and workbook attachment.
- Placement Head weekly/monthly scheduled digest, recipient management, delivery logs and retry controls.

## Current implementation status

The repository now contains the first Copilot delivery slice:
- A role-aware Copilot chat launcher is mounted in the student, placement workspace, and college-admin areas.
- The server uses the OpenAI Responses API with a strict, role-specific tool allow-list for student-owned interview summaries, placement snapshots, competency gaps, and deterministic score rankings.
- Copilot conversations and messages persist privately per user in Supabase, with row-level policies; migration 031 has been applied.
- Students can download a personal XLSX workbook; placement users can download a multi-sheet placement analytics workbook, with data limited by existing RLS. The exporter creates an actual XLSX file without adding a spreadsheet package dependency.
- A report-email endpoint is implemented for sending the workbook only to the signed-in user's verified email, using Resend and an explicit button action. Delivery events are audited in Supabase; migration 032 has been applied. The Resend API key and verified sender address still need configuration before this action becomes available.

Not included in this first slice: arbitrary recipient emails, scheduled weekly digests, Google Sheets two-way synchronization, conversation search/multiple threads, and direct admin data-entry workflows through chat. These require recipient approval, provider/OAuth setup, and additional review.

## Current repository baseline

As of this specification:
- HR and Domain reports already use the OpenAI Responses API for structured assessment generation.
- Placement overview, activity, batch access, and analytics queries already exist and are useful foundations for Copilot read tools.
- Google Sheets is not currently wired into the application. Google Drive/Sheets account authorization is not configured in this project; Sheets can be added as an import/export and reporting surface, while Supabase remains the secure source of truth.
- The current roles include `student`, `placement_staff`, `placement_head`, and `college_admin`.
- The data layer is Supabase/PostgreSQL with college-aware membership checks and row-level security; every new tool must preserve these boundaries.

## Demo guidance

The Monday demo should not advertise unimplemented email or Excel automation as if it already works. If a read-only Copilot prototype is included, use a small set of validated queries and clearly label it as a preview until permission, data accuracy, and end-to-end testing have passed. Demonstrate Excel/email delivery only after a real workbook has been generated, opened and checked, and a test email has been delivered to an authorized recipient.
