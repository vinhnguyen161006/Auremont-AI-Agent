# Ingestion and conflict checks

## From file to RAG

### Upload

1. Check the size, extension and file signature. Create the `documents` row, then move it to `processing`.
2. Parse the PDF or DOCX into sections with page numbers and scan the text for prompt injection. An unsafe file
   becomes `blocked`.
3. Send the text to Gemini with a fixed output schema. It proposes the category, scope, dates, legal metadata and a
   confidence. There is no local fallback: an API error or an invalid response marks the document `failed`.
4. Store the original file in MinIO and the proposal in MySQL.
5. Stop. The document is `completed` with `review_status=pending` and `is_current=false`, so it cannot be searched.

### Approval

6. An Admin corrects or accepts the proposal. This starts indexing.
7. Chunk by category: legal, table (`price_list`, `inventory_snapshot`, `payment_schedule`) or general.
8. Embed in batches and write to Qdrant with `is_current=false`.
9. Take a MySQL lock per project and category, then compare with documents in the same scope.
10. Commit the decision in MySQL first. Only a clean document that is legally in force is then published with
    `is_current=true`. If publishing fails, the document stays hidden and a re-index repairs it.

With `CLASSIFICATION_REQUIRE_ADMIN_APPROVAL_BEFORE_INDEXING=false`, a confident proposal skips the approval step.

A search only returns points that are approved, current, readable by the asker and in the right project.

## Editing metadata after ingestion, and visibility

- PATCH keeps every field that is not sent.
- On an approved document, changing `category` returns `409` because it needs quarantine, a conflict rescan and a controlled re-index. Changing `subdivision_names`, `building_codes` or `unit_types` also returns `409` because it needs a conflict rescan. The UI locks these fields instead of allowing an unsafe payload-only correction.
- A metadata update runs in two phases: phase 1 writes the metadata to Qdrant with `is_current=false` while holding the row lock, then commits MySQL; phase 2 locks and re-reads the latest row and only then publishes the real `is_current`. A phase 2 failure leaves the document safely quarantined.
- Legal status `not_yet_effective`, `expired`, `repealed` or `replaced` always keeps `is_current=false`.
- Visibility can only change once ingestion is `completed`. `internal → public` quarantines first, commits MySQL, then publishes from the freshly re-read row. `public → internal` writes the more restrictive level to Qdrant before the MySQL commit.

## When two documents are compared

Two documents are only compared when:

- they have the same category;
- they belong to the same project, or neither has a project;
- their metadata does not prove they cover separate scopes.

Scope is judged hierarchically:

- subdivisions or buildings present on both sides but with no overlap are evidence of separate scopes;
- the same subdivision/building must still be compared even when the unit-type lists differ, because the difference may be a version that adds or removes unit types;
- only when no location overlaps can unit types that are present but disjoint separate the scopes;
- empty metadata means "unknown", not evidence of a different scope.

After the scope step:

- `price_list`: compare prices by normalised code (`BE1-1201` and `BE1.1201` are the same code), understanding tables with VND in the header, compound amounts such as `3 tỷ 500 triệu` and the form `3.500 triệu`; footnotes/conditions such as "đã gồm VAT" versus "chưa gồm VAT" are compared too;
- other categories: compare the same clause anchor when a percentage, amount, date, duration or value position changes;
- the text comparator catches affirmative/negative changes such as "được" versus "không được";
- for categories other than `price_list`, the same title after removing the extension, separators and version/edition/month/batch/quarter markers is a fallback conflict if the meaningful content still differs;
- legal documents with the same document number are treated as the same identity even if the uploaded titles differ;
- different titles need a shared fact, polarity or legal-identity anchor;
- without a project, an extra title/legal identity, metadata overlap, shared price code or shared fact anchor is required;
- a different version/period does not rule out a conflict, because retrieval does not yet filter by effective date.

Exactly identical or meaningfully normalised identical content is a duplicate, not a conflict. The new upload is `blocked`, `rejected`, `is_current=false`, and the duplicate's ID is stored in the classification reason so it does not take up top-k slots or citations. A missing source for a sibling makes the scan fail closed; the new document is not activated.

## Resolving a conflict

- Lock the related conflicts, inactive relations and documents in a fixed order.
- The winner must be `completed`, must not carry a legal status that is not yet or no longer in force, and must not be the target of an approved `REPLACES`, `SUPERSEDES` or `REPEALS` relation.
- Phase 1 quarantines both the loser and the winner in Qdrant, then commits the MySQL decision. A timeout therefore cannot publish an Admin decision that was never committed.
- Phase 2 locks and re-reads the winner, and only enables it if no OPEN conflict remains and no other relation retired it between the two phases.
- Remaining OPEN edges whose endpoints are both `blocked` are closed automatically.
- If the commit outcome is unknown, there is no compensation that re-enables old data; both sides stay quarantined for a safe retry.

## Replace / repeal relations

When `REPLACES`, `SUPERSEDES` or `REPEALS` is approved:

- source and target are locked in ID order;
- the source must be `completed`, `approved`, `is_current=true` and legally active;
- the target must also be a `completed`, `approved`, current document, so an upload still `processing` cannot be retired;
- the target is switched off in Qdrant before the MySQL commit; the target becomes `blocked`, `is_current=false`;
- `REPEALS` sets the target's legal status to `repealed`; the target of `REPLACES/SUPERSEDES` becomes `replaced`;
- if the commit loses its ACK, the target stays quarantined instead of being revived by compensation.
