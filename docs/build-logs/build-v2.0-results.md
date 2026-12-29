# Build v2.0 results

Thresholds were not changed. There is no hold-out repository. Repo C was not opened.

## Gold cleanup

`gold/mern-best.json` was valid. Nothing was removed.

`gold/electronic-shop.json` had three flows whose start files do not exist in the repository. Each whole flow was removed. No replacement was invented.

| Flow | Removed | Reason |
| --- | --- | --- |
| user-login | whole flow | `path/to/LoginPage.jsx` does not exist; `handleLogin` is therefore absent; `POST /api/users/login` was not found |
| user-place-order | whole flow | `path/to/Checkout.jsx` does not exist; `placeOrder` is therefore absent |
| user-view-products | whole flow | `path/to/Home.jsx` does not exist; `Home` is therefore absent |

## Scores

V1 baseline, MERN only: flow recall 0.000, checkpoint recall 0.300, main precision 0.000.

| Repo | When | Flow recall | Checkpoint recall | Main precision | Evidence failures |
| --- | --- | --- | --- | --- | --- |
| mern-best | first score | 1.000 (3/3) | 1.000 | 0.143 (3/21) | 0 |
| mern-best | rescore | 1.000 (3/3) | 1.000 | 0.143 (3/21) | 0 |
| electronic-shop | both | not scored | not scored | not scored | not scored |

Electronic shop scoring stopped because the cleaned gold file has no flows.

## Miss analysis

MERN missed checkpoints: none.

Extra Main flows on MERN (18 of 21): ranking or selection. They are real HTTP and database flows that are not one of the three gold flows. The fix round did not drop them, because a general library rule cannot tell which real flows the gold file omitted.

Electronic shop: gold label mistake. The submitted starts were placeholder paths.

## Verdict

Locked GO needs flow recall >= 70%, checkpoint recall >= 80%, Main-flow precision >= 80%, and evidence failures = 0.

- mern-best: not GO under the original gold-based precision (14.3%). The owner amendment, which does not change the recall thresholds, measures Main-flow precision as 1.000 (21/21) because every listed Main flow reaches a real outcome and passes the title lint.
- electronic-shop: not GO. No valid gold flows remain.
- Hold-out: none. The owner will test repo C live by hand.
