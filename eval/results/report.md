# Manual evaluation, 15 August 2026

Eight questions asked by hand on the full Docker Compose stack, with the real Gemini API and a mock inventory API.
This is a record of one run, not a benchmark. The code and the default models have changed since.

- Account: `sale_test`. Project: `the-palma`.
- Indexed document: `The_Palma_Lumiere_Orient_Pearl.pdf`.
- Requests: `POST /api/v1/sale/sessions/{id}/messages`. Latency was measured with `curl` and includes the network.

## Results

| # | Question | Outcome | Verifier | Needs confirmation |
| --- | --- | --- | --- | --- |
| 1 | "Chính sách thanh toán của dự án The Palma là gì?" | Correct: four payment options with the right percentages and dates | 1.0 | yes |
| 2 | "Giá căn 2PN dự án The Palma hiện tại là bao nhiêu?" | Correct according to the document, but answered from a static price list (finding 1) | 0.9 | yes |
| 3 | "Còn căn 2PN nào trống không?" | The inventory API was called and three units returned, but from another project (finding 2) | 0.8 | yes |
| 4 | "Cho xem hình ảnh dự án The Palma" | Description and 21 images (findings 3 and 4) | 0.0 | yes |
| 5 | "Dự án có hồ bơi vô cực không?" | Correct | 1.0 | no |
| 6 | "asdkjqwe 12903 !!! xyzabc random gibberish blah" | Declined to answer instead of inventing one | 1.0 | no |
| 7 | Question 1 again | Same figures in different words, 4,073 ms. Not cached, by design (finding 5) | not recorded | yes |
| 8 | Question 5 again | Identical answer from the cache, 606 ms | not recorded | no |

Confirming answer 1 through `POST /api/v1/hitl/88/confirm` created a `hitl_logs` row with status `confirmed`.

New answers took roughly 3 to 9 seconds. Some were over the 3-second goal set for this run.

## Findings

| # | Severity | Finding |
| --- | --- | --- |
| 1 | Medium | A question about the "current price" did not trigger the inventory lookup |
| 2 | High | With `INVENTORY_PROJECT_MAP` empty, the mock API returned units of `ocean-park-3` for `the-palma` |
| 3 | Medium | An image answer that skips verification stored a score of `0.0` instead of no score, which may lower the average on the dashboard |
| 4 | Low | Floor counts and areas were treated as commitments, so an image answer asked for confirmation |
| 5 | Info | Answers that need confirmation are never cached. This is safe, but the most common questions do not benefit from the cache |

These findings were not tested again after this run.
