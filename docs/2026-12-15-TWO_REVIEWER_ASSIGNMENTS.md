# Two-Reviewer Study Assignments and Overlap Set

> Historical design (2026-12-15). The [three-reviewer Tier 1 IM design](../README.md) supersedes these assignments. The two-reviewer manifest was removed; do not use these question numbers for the current cohort.

Source sample manifests: `data/study/real-pocqi-sample-manifest.json`, `data/study/medsp1000-sample-manifest.json`

## Overview

Both studies (`real_pocqi` and `medsp1000`) use their frozen 100-case random samples (`#1–#100`, where question number = `sample_index + 1`), distributed across two reviewers (`reviewer1` / `R002` and `reviewer2` / `R003`):

| Metric | Real-POCQi (single-turn) | MedSP1000 (8-turn) | Both studies combined |
|---|---:|---:|---:|
| Total unique cases | 100 | 100 | 200 |
| Shared blind overlap cases (both reviewers) | 10 | 10 | 20 |
| Unique cases for `reviewer1` (`R002`) | 45 | 45 | 90 |
| Unique cases for `reviewer2` (`R003`) | 45 | 45 | 90 |
| Total assigned to `reviewer1` (`R002`) | 55 | 55 | 110 |
| Total assigned to `reviewer2` (`R003`) | 55 | 55 | 110 |
| Total physician-case gradings | 110 | 110 | 220 |

## Sampling and Split Method

1. **Frozen 100-case samples:**
   - **Real-POCQi:** Proportional specialty-stratified random sample of 100 out of 620 questions across all 30 specialties (largest-remainder allocation with floor of 1 per specialty, seed `pe-real-pocqi-v1`).
   - **MedSP1000:** Simple random sample of 100 out of 200 eight-turn scenarios (seed `pe-medsp1000-v1`).
2. **10-case blind overlap set per study:**
   - One case is selected from each 10-case decile (`#1–10`, `#11–20`, …, `#91–100`) by deterministic `hashSort` (`pe-real-pocqi-v1:two-reviewer-v1` / `pe-medsp1000-v1:two-reviewer-v1`), requiring **10 distinct specialties** for Real-POCQi and **10 distinct MedEdPORTAL parent packets** for MedSP1000.
   - Because one overlap case falls in each decile, overlap cases are evenly interleaved across both reviewers' 55-case queues (roughly every 5–6 questions) and are unmarked in the UI.
3. **45 / 45 unique split:**
   - The remaining 90 cases are sorted by `(specialty, sample_index)` for Real-POCQi and `(parent_packet, sample_index)` for MedSP1000, then dealt alternately to `reviewer1` and `reviewer2` so group counts differ by at most 1.
4. **Admin assignment range strings:**
   - **Real-POCQi `reviewer1`:** `2, 5, 7-10, 13-14, 16-19, 21-22, 26, 29, 33-37, 39, 44-49, 51-52, 55-56, 58, 62, 64-66, 68, 71-73, 75, 77-79, 81, 83-86, 90-92, 97-98`
   - **Real-POCQi `reviewer2`:** `1-4, 6, 11-12, 15, 17, 20, 22-25, 27-28, 30-32, 35, 38, 40-43, 49-51, 53-54, 57, 59-61, 63, 65, 67, 69-70, 72, 74, 76, 80, 82, 86-89, 92-96, 99-100`
   - **MedSP1000 `reviewer1`:** `3, 5-6, 8, 10-12, 14, 16-17, 21, 23-25, 30-33, 37, 39-40, 44-53, 55, 57-61, 63, 66-68, 70, 72, 75-76, 78, 80, 82, 85, 88, 90-91, 96, 98-99`
   - **MedSP1000 `reviewer2`:** `1-2, 4-5, 7, 9, 13-15, 18-20, 22, 24, 26-29, 34-38, 41-43, 45, 52, 54, 56, 62, 64-65, 67, 69, 71, 73-75, 77, 79, 81, 83-84, 86-87, 89-95, 97, 100`

## Overlap Sets (10 Cases per Study)

### Real-POCQi Overlap Set (10 distinct specialties)

| Q# | `sample_index` | `question_id` | Specialty | `reviewer1` Queue Pos | `reviewer2` Queue Pos |
|---:|---:|---|---|---:|---:|
| #2 | 1 | `f6d2e29b-6040-4e45-be4f-a7a1a64a617e` | Endocrinology | 1 | 2 |
| #17 | 16 | `466709d9-8b7e-49ea-818f-ec4ac365fe19` | Gastroenterology | 10 | 9 |
| #22 | 21 | `1ba1604e-256f-464e-8c6d-e67ebe23631f` | Pediatrics | 14 | 11 |
| #35 | 34 | `d67ee15b-41b0-402c-9331-b277585bf791` | Rheumatology | 19 | 20 |
| #49 | 48 | `fd9d6e48-710a-45c4-a8bc-be35c89ef707` | Allergy & Immunology | 28 | 26 |
| #51 | 50 | `b8ada464-0c87-4383-a0fa-62f69967dbdd` | Orthopedics | 29 | 28 |
| #65 | 64 | `c54187ac-2149-4e19-be10-2f7e22b5a938` | Neurology | 36 | 36 |
| #72 | 71 | `b1feb93d-6c48-42fd-8108-f5d077787541` | Psychiatry | 40 | 40 |
| #86 | 85 | `be2fd7e4-3a4e-4e0e-b297-729392db16b4` | Infectious Disease | 50 | 45 |
| #92 | 91 | `3830cec6-217f-4675-b23f-2d0c6d8994c8` | Ophthalmology | 53 | 49 |

### MedSP1000 Overlap Set (10 distinct MedEdPORTAL parent packets)

| Q# | `sample_index` | `question_id` | Source Scenario Path | `reviewer1` Queue Pos | `reviewer2` Queue Pos |
|---:|---:|---|---|---:|---:|
| #5 | 4 | `mededportal_7833__scenario2` | `mededportal_7833/scenario2` | 2 | 4 |
| #14 | 13 | `mededportal_10011__scenario2` | `mededportal_10011/scenario2` | 8 | 8 |
| #24 | 23 | `mededportal_9087__scenario13` | `mededportal_9087/scenario13` | 13 | 14 |
| #37 | 36 | `mep_2374-8265.11328-s001__scenario1` | `mep_2374-8265.11328-s001/scenario1` | 19 | 22 |
| #45 | 44 | `mededportal_10205__scenario3` | `mededportal_10205/scenario3` | 23 | 27 |
| #52 | 51 | `mededportal_145__scenario1` | `mededportal_145/scenario1` | 30 | 28 |
| #67 | 66 | `mededportal_10166__scenario3` | `mededportal_10166/scenario3` | 40 | 34 |
| #75 | 74 | `mep_2374-8265.10957-s001__scenario6` | `mep_2374-8265.10957-s001/scenario6` | 44 | 39 |
| #90 | 89 | `mep_2374-8265.10873-s001__scenario3` | `mep_2374-8265.10873-s001/scenario3` | 51 | 48 |
| #91 | 90 | `mededportal_9383__scenario1` | `mededportal_9383/scenario1` | 52 | 49 |

## Real-POCQi Specialty Balance (All 30 Specialties)

| Specialty | Total in 100 | Overlap | `reviewer1` total | `reviewer2` total |
|---|---:|---:|---:|---:|
| Cardiology | 9 | 0 | 5 | 4 |
| Endocrinology | 9 | 1 | 5 | 5 |
| Oncology / Hematology | 8 | 0 | 4 | 4 |
| OB / GYN | 7 | 0 | 4 | 3 |
| Dermatology | 6 | 0 | 3 | 3 |
| Rheumatology | 6 | 1 | 3 | 4 |
| Infectious Disease | 5 | 1 | 3 | 3 |
| Neurology | 5 | 1 | 3 | 3 |
| Psychiatry | 4 | 1 | 2 | 3 |
| Surgery | 4 | 0 | 2 | 2 |
| Allergy & Immunology | 3 | 1 | 2 | 2 |
| Internal Medicine | 3 | 0 | 2 | 1 |
| Nephrology | 3 | 0 | 1 | 2 |
| Pediatrics | 3 | 1 | 2 | 2 |
| Anesthesiology | 2 | 0 | 1 | 1 |
| Critical Care | 2 | 0 | 1 | 1 |
| Emergency Medicine | 2 | 0 | 1 | 1 |
| Family Medicine | 2 | 0 | 1 | 1 |
| Gastroenterology | 2 | 1 | 1 | 2 |
| Orthopedics | 2 | 1 | 1 | 2 |
| Primary Care | 2 | 0 | 1 | 1 |
| Pulmonology | 2 | 0 | 1 | 1 |
| Transplantation | 2 | 0 | 1 | 1 |
| Genetics | 1 | 0 | 1 | 0 |
| Hospital-Based Medicine | 1 | 0 | 0 | 1 |
| Ophthalmology | 1 | 1 | 1 | 1 |
| Otolaryngology | 1 | 0 | 1 | 0 |
| Radiology | 1 | 0 | 1 | 0 |
| Surgical Oncology | 1 | 0 | 1 | 0 |
| Urology | 1 | 0 | 0 | 1 |

## Complete Case Inventory

### Real-POCQi (100 Cases)

| Q# | `question_id` | Specialty | Assignment | `reviewer1` Pos | `reviewer2` Pos |
|---:|---|---|---|---:|---:|
| #1 | `1e30bec4-c70c-4af6-967f-a80fe8568277` | Rheumatology | `reviewer2` | — | 1 |
| #2 | `f6d2e29b-6040-4e45-be4f-a7a1a64a617e` | Endocrinology | `overlap` | 1 | 2 |
| #3 | `40ec31e1-0aed-4512-bd97-da2c8afd3609` | Critical Care | `reviewer2` | — | 3 |
| #4 | `147393e1-de09-42d9-b9e6-258f211451eb` | Nephrology | `reviewer2` | — | 4 |
| #5 | `8c833ccc-640c-450e-9132-893874cf7642` | Cardiology | `reviewer1` | 2 | — |
| #6 | `2fc2559e-8a56-48ea-9b36-83a9a20ddcb1` | Emergency Medicine | `reviewer2` | — | 5 |
| #7 | `065212a4-8bc8-4106-a8f1-3739889b5d16` | Neurology | `reviewer1` | 3 | — |
| #8 | `8fc112d7-095e-4897-9e21-960516e5fba8` | Infectious Disease | `reviewer1` | 4 | — |
| #9 | `f813362d-31e2-4166-954f-526a6f4fd04b` | Surgery | `reviewer1` | 5 | — |
| #10 | `fbdffcef-d90e-4fee-aea5-2be5f3f6dc40` | Internal Medicine | `reviewer1` | 6 | — |
| #11 | `0a3b4680-fbb8-4715-82c9-b160c31f40cf` | Surgery | `reviewer2` | — | 6 |
| #12 | `6b57eee9-7107-4f46-b9c1-6dc7964cfadf` | Gastroenterology | `reviewer2` | — | 7 |
| #13 | `9b1a4758-2998-48d4-8622-cd8eee6b8424` | Anesthesiology | `reviewer1` | 7 | — |
| #14 | `eacf7ea4-83a5-465b-9a7b-09ff88af37c1` | Rheumatology | `reviewer1` | 8 | — |
| #15 | `8bdafa4f-516d-46f8-b927-782aff96a549` | Oncology / Hematology | `reviewer2` | — | 8 |
| #16 | `86ec2df5-b67b-47db-bd2e-5b43af0cf33a` | OB / GYN | `reviewer1` | 9 | — |
| #17 | `466709d9-8b7e-49ea-818f-ec4ac365fe19` | Gastroenterology | `overlap` | 10 | 9 |
| #18 | `24905de6-a1ab-458c-a358-4509c300b2fe` | Emergency Medicine | `reviewer1` | 11 | — |
| #19 | `245015b7-7733-4857-bd42-d2eaf7df9464` | Oncology / Hematology | `reviewer1` | 12 | — |
| #20 | `0db2f16c-4e75-487d-8f18-c86adf050e5b` | Oncology / Hematology | `reviewer2` | — | 10 |
| #21 | `26e0e621-c6b2-4ff8-a48f-c88f5b98ecec` | Genetics | `reviewer1` | 13 | — |
| #22 | `1ba1604e-256f-464e-8c6d-e67ebe23631f` | Pediatrics | `overlap` | 14 | 11 |
| #23 | `0b2881a1-e68e-44bf-98d4-957aa3d68f3f` | Rheumatology | `reviewer2` | — | 12 |
| #24 | `c157e756-e008-4485-9824-7e2e96ce8c9a` | Psychiatry | `reviewer2` | — | 13 |
| #25 | `befebf10-8802-4670-9060-8364a13f56c0` | Dermatology | `reviewer2` | — | 14 |
| #26 | `63ecb0ab-f121-4389-b801-ec4df485ec8d` | Surgery | `reviewer1` | 15 | — |
| #27 | `41b1cbcd-4a7e-4d54-bb06-7b6cb6a7ec65` | Cardiology | `reviewer2` | — | 15 |
| #28 | `6c4446ce-3ee2-42a9-bb4b-8d7bd366e4ef` | Infectious Disease | `reviewer2` | — | 16 |
| #29 | `c0be7071-1914-44b6-8119-39756aa1b222` | Cardiology | `reviewer1` | 16 | — |
| #30 | `2d66257d-2ac6-4e8c-806c-fb4af7f0b79f` | Transplantation | `reviewer2` | — | 17 |
| #31 | `fa6e0270-d1d4-47e6-b12c-b84871c599da` | OB / GYN | `reviewer2` | — | 18 |
| #32 | `8b83a841-253a-4d25-98ee-109ae07f5141` | Cardiology | `reviewer2` | — | 19 |
| #33 | `258db532-dfb4-4507-8de7-7969f846f28c` | Oncology / Hematology | `reviewer1` | 17 | — |
| #34 | `1c26e603-4dcf-4c07-857c-5d87db1d20f4` | Cardiology | `reviewer1` | 18 | — |
| #35 | `d67ee15b-41b0-402c-9331-b277585bf791` | Rheumatology | `overlap` | 19 | 20 |
| #36 | `2f7eaad5-fff4-433e-8bab-ee3e825d1390` | OB / GYN | `reviewer1` | 20 | — |
| #37 | `c5802590-67ad-4fbf-a134-b98211dc786a` | Rheumatology | `reviewer1` | 21 | — |
| #38 | `644bf5ce-0674-4ef5-9bb3-7e7dbaad76c8` | OB / GYN | `reviewer2` | — | 21 |
| #39 | `0f5b6ff2-0441-4f38-bdcc-97ffa20a2ac3` | Dermatology | `reviewer1` | 22 | — |
| #40 | `863f19bd-f4ff-4ef5-b73b-a84fe226690c` | Endocrinology | `reviewer2` | — | 22 |
| #41 | `0e9e99f5-0600-4252-b018-3ac29deaf815` | Oncology / Hematology | `reviewer2` | — | 23 |
| #42 | `d974ebf4-199d-4388-a322-6791d3e36498` | Hospital-Based Medicine | `reviewer2` | — | 24 |
| #43 | `18972b64-8043-4ba5-ba67-803482bf81dd` | Family Medicine | `reviewer2` | — | 25 |
| #44 | `5fcca67d-308d-410e-a1d8-8080458e3bb2` | OB / GYN | `reviewer1` | 23 | — |
| #45 | `e2a8acbb-d153-49f0-ad8f-e62bc63abd2c` | Otolaryngology | `reviewer1` | 24 | — |
| #46 | `ba5ee80f-e041-45fc-ad96-062c55f1be58` | Oncology / Hematology | `reviewer1` | 25 | — |
| #47 | `96d8a8cc-2e16-44df-a30a-24d358dc5af3` | Family Medicine | `reviewer1` | 26 | — |
| #48 | `a919e416-f77b-46bd-95b3-5d1388fcabdf` | Allergy & Immunology | `reviewer1` | 27 | — |
| #49 | `fd9d6e48-710a-45c4-a8bc-be35c89ef707` | Allergy & Immunology | `overlap` | 28 | 26 |
| #50 | `02b9afae-f5de-4175-80e5-9aa12067ec24` | Primary Care | `reviewer2` | — | 27 |
| #51 | `b8ada464-0c87-4383-a0fa-62f69967dbdd` | Orthopedics | `overlap` | 29 | 28 |
| #52 | `064543ac-00c6-4b43-8fe8-e40c01e5c19c` | Endocrinology | `reviewer1` | 30 | — |
| #53 | `78811f60-4f3d-46a5-883d-37e0d8de0350` | Endocrinology | `reviewer2` | — | 29 |
| #54 | `c8685308-18e5-4e05-a623-bbb69432b018` | OB / GYN | `reviewer2` | — | 30 |
| #55 | `4f59bea9-3f53-4633-9417-79122e18336a` | Endocrinology | `reviewer1` | 31 | — |
| #56 | `03fc11c4-e95e-459b-8ca0-50417c00e74d` | Nephrology | `reviewer1` | 32 | — |
| #57 | `6f304d62-1797-4054-99d6-46b1cc4947a5` | Surgery | `reviewer2` | — | 31 |
| #58 | `db317a9d-b40f-4e14-a6b1-81d6343597a4` | OB / GYN | `reviewer1` | 33 | — |
| #59 | `05d7fe92-7253-42f3-8875-3b1ff5f97f61` | Pediatrics | `reviewer2` | — | 32 |
| #60 | `86f5afde-37a0-4872-89a2-4ceecb40a97c` | Nephrology | `reviewer2` | — | 33 |
| #61 | `94889c1e-e28a-4cd1-91e2-d5a9cb628c39` | Cardiology | `reviewer2` | — | 34 |
| #62 | `08022400-6580-40f5-ad02-63f7014ae985` | Cardiology | `reviewer1` | 34 | — |
| #63 | `205007d8-18f6-4891-abd6-9e83866d5204` | Neurology | `reviewer2` | — | 35 |
| #64 | `dc3106bf-b213-40a4-bf94-53219b484539` | Radiology | `reviewer1` | 35 | — |
| #65 | `c54187ac-2149-4e19-be10-2f7e22b5a938` | Neurology | `overlap` | 36 | 36 |
| #66 | `1aa660ca-b65a-4a37-98cd-4ca19110e397` | Infectious Disease | `reviewer1` | 37 | — |
| #67 | `582f49b3-fc45-4e10-8853-cd6572f94195` | Internal Medicine | `reviewer2` | — | 37 |
| #68 | `a6b99587-67c7-40d9-a2d9-3b1ac557c223` | Neurology | `reviewer1` | 38 | — |
| #69 | `34d58159-a7be-4979-85be-99e135f9b4f9` | Endocrinology | `reviewer2` | — | 38 |
| #70 | `0bcd724e-30ba-41ed-96b6-f1594d5eb192` | Cardiology | `reviewer2` | — | 39 |
| #71 | `29799072-170b-46a5-817c-f5ffb9433286` | Internal Medicine | `reviewer1` | 39 | — |
| #72 | `b1feb93d-6c48-42fd-8108-f5d077787541` | Psychiatry | `overlap` | 40 | 40 |
| #73 | `7deae12d-f2c9-4869-9470-4f1bfd70b86a` | Endocrinology | `reviewer1` | 41 | — |
| #74 | `81ca5a96-75b1-48fd-9c24-64c1edd9f0d9` | Dermatology | `reviewer2` | — | 41 |
| #75 | `118415fb-c446-4f1a-9ba4-a75c4ce338f3` | Pulmonology | `reviewer1` | 42 | — |
| #76 | `598141cf-c732-42ac-b607-d6e8fecf92d4` | Urology | `reviewer2` | — | 42 |
| #77 | `b9fe2253-4f5c-4891-99af-2020bd6a7220` | Dermatology | `reviewer1` | 43 | — |
| #78 | `1e45e014-c0cf-4c93-ba3e-0d61da24d015` | Critical Care | `reviewer1` | 44 | — |
| #79 | `ac17f31c-fdb8-41eb-9b3c-09a30e4304c1` | Transplantation | `reviewer1` | 45 | — |
| #80 | `f42d92c3-152f-46d2-b586-8d15909f2ccd` | Oncology / Hematology | `reviewer2` | — | 43 |
| #81 | `45b205af-f8ef-4b71-97a6-683ffc049b39` | Psychiatry | `reviewer1` | 46 | — |
| #82 | `2cef781c-7e47-4355-ba0e-c22ccea92066` | Endocrinology | `reviewer2` | — | 44 |
| #83 | `150c8362-0b46-4d76-b0a8-abade612cab5` | Primary Care | `reviewer1` | 47 | — |
| #84 | `0640530b-7acf-49c5-b4df-3ffc3356822b` | Pediatrics | `reviewer1` | 48 | — |
| #85 | `d43a0877-2d88-4348-809c-2462f567f713` | Oncology / Hematology | `reviewer1` | 49 | — |
| #86 | `be2fd7e4-3a4e-4e0e-b297-729392db16b4` | Infectious Disease | `overlap` | 50 | 45 |
| #87 | `e9bfce86-620c-44ed-a543-b583cc0ec2e2` | Orthopedics | `reviewer2` | — | 46 |
| #88 | `0049403c-14f3-42c6-a458-c3e8c23ff06b` | Psychiatry | `reviewer2` | — | 47 |
| #89 | `827d97b9-726d-4a3d-8b6d-b5645bfe84db` | Dermatology | `reviewer2` | — | 48 |
| #90 | `3b860f49-a5ee-4aea-be7f-35886cfc9a08` | Surgical Oncology | `reviewer1` | 51 | — |
| #91 | `d82bf66f-37d1-4442-b3b8-447148b4b44c` | Dermatology | `reviewer1` | 52 | — |
| #92 | `3830cec6-217f-4675-b23f-2d0c6d8994c8` | Ophthalmology | `overlap` | 53 | 49 |
| #93 | `7166ebd6-dae6-45ee-88d9-00e23af5a714` | Infectious Disease | `reviewer2` | — | 50 |
| #94 | `2010793f-a415-4c26-bd93-52ef3e1ef724` | Neurology | `reviewer2` | — | 51 |
| #95 | `378674b4-691b-41a5-a37b-34547921ec3b` | Pulmonology | `reviewer2` | — | 52 |
| #96 | `01027fb8-7621-4c2f-8691-b48f2dc55534` | Allergy & Immunology | `reviewer2` | — | 53 |
| #97 | `51f7aff7-059e-4b5a-a06c-03f2519aea56` | Cardiology | `reviewer1` | 54 | — |
| #98 | `04a941cf-b6ef-46d6-932e-ef8f5be7b189` | Endocrinology | `reviewer1` | 55 | — |
| #99 | `1f31941b-4807-484f-8881-8a37696c5331` | Rheumatology | `reviewer2` | — | 54 |
| #100 | `a0d008c9-3930-4b1b-8dab-e141065e8dad` | Anesthesiology | `reviewer2` | — | 55 |

### MedSP1000 (100 Cases)

| Q# | `question_id` | Source Scenario Path | Assignment | `reviewer1` Pos | `reviewer2` Pos |
|---:|---|---|---|---:|---:|
| #1 | `mep-13-10541-s001__scenario1` | `mep-13-10541-s001/scenario1` | `reviewer2` | — | 1 |
| #2 | `mededportal_9759__scenario1` | `mededportal_9759/scenario1` | `reviewer2` | — | 2 |
| #3 | `mededportal_9525__scenario1` | `mededportal_9525/scenario1` | `reviewer1` | 1 | — |
| #4 | `mededportal_9539__scenario4` | `mededportal_9539/scenario4` | `reviewer2` | — | 3 |
| #5 | `mededportal_7833__scenario2` | `mededportal_7833/scenario2` | `overlap` | 2 | 4 |
| #6 | `mep-15-10826-s001__scenario2` | `mep-15-10826-s001/scenario2` | `reviewer1` | 3 | — |
| #7 | `mep_2374-8265.11163-s001__scenario1` | `mep_2374-8265.11163-s001/scenario1` | `reviewer2` | — | 5 |
| #8 | `mededportal_10046__scenario2` | `mededportal_10046/scenario2` | `reviewer1` | 4 | — |
| #9 | `mededportal_9681__scenario1` | `mededportal_9681/scenario1` | `reviewer2` | — | 6 |
| #10 | `mep_2374-8265.11149-s001__scenario1` | `mep_2374-8265.11149-s001/scenario1` | `reviewer1` | 5 | — |
| #11 | `mep_2374-8265.11104-s001_1__scenario18` | `mep_2374-8265.11104-s001_1/scenario18` | `reviewer1` | 6 | — |
| #12 | `mep_2374-8265.11298-s001__scenario4` | `mep_2374-8265.11298-s001/scenario4` | `reviewer1` | 7 | — |
| #13 | `mep_2374-8265.11120-s001__scenario4` | `mep_2374-8265.11120-s001/scenario4` | `reviewer2` | — | 7 |
| #14 | `mededportal_10011__scenario2` | `mededportal_10011/scenario2` | `overlap` | 8 | 8 |
| #15 | `mep_2374-8265.11248-s001__scenario1` | `mep_2374-8265.11248-s001/scenario1` | `reviewer2` | — | 9 |
| #16 | `mededportal_10373__scenario1` | `mededportal_10373/scenario1` | `reviewer1` | 9 | — |
| #17 | `mededportal_8139__scenario1` | `mededportal_8139/scenario1` | `reviewer1` | 10 | — |
| #18 | `mededportal_10373__scenario2` | `mededportal_10373/scenario2` | `reviewer2` | — | 10 |
| #19 | `mededportal_9907__scenario1` | `mededportal_9907/scenario1` | `reviewer2` | — | 11 |
| #20 | `mededportal_10166__scenario4` | `mededportal_10166/scenario4` | `reviewer2` | — | 12 |
| #21 | `mededportal_9907__scenario2` | `mededportal_9907/scenario2` | `reviewer1` | 11 | — |
| #22 | `mep_2374-8265.11104-s001_1__scenario11` | `mep_2374-8265.11104-s001_1/scenario11` | `reviewer2` | — | 13 |
| #23 | `mep_2374-8265.11120-s001__scenario5` | `mep_2374-8265.11120-s001/scenario5` | `reviewer1` | 12 | — |
| #24 | `mededportal_9087__scenario13` | `mededportal_9087/scenario13` | `overlap` | 13 | 14 |
| #25 | `mep_2374-8265.11244-s001__scenario1` | `mep_2374-8265.11244-s001/scenario1` | `reviewer1` | 14 | — |
| #26 | `mededportal_7833__scenario3` | `mededportal_7833/scenario3` | `reviewer2` | — | 15 |
| #27 | `mededportal_1132__scenario5` | `mededportal_1132/scenario5` | `reviewer2` | — | 16 |
| #28 | `mededportal_9087__scenario1` | `mededportal_9087/scenario1` | `reviewer2` | — | 17 |
| #29 | `mep_2374-8265.10873-s001__scenario4` | `mep_2374-8265.10873-s001/scenario4` | `reviewer2` | — | 18 |
| #30 | `mededportal_9089__scenario2` | `mededportal_9089/scenario2` | `reviewer1` | 15 | — |
| #31 | `mededportal_9026__scenario1` | `mededportal_9026/scenario1` | `reviewer1` | 16 | — |
| #32 | `mep-15-10857-s001__scenario1` | `mep-15-10857-s001/scenario1` | `reviewer1` | 17 | — |
| #33 | `mep_2374-8265.11249-s001__scenario2` | `mep_2374-8265.11249-s001/scenario2` | `reviewer1` | 18 | — |
| #34 | `mep_2374-8265.11327-s001__scenario3` | `mep_2374-8265.11327-s001/scenario3` | `reviewer2` | — | 19 |
| #35 | `mep_2374-8265.11237-s001__scenario2` | `mep_2374-8265.11237-s001/scenario2` | `reviewer2` | — | 20 |
| #36 | `mep_2374-8265.10957-s001__scenario4` | `mep_2374-8265.10957-s001/scenario4` | `reviewer2` | — | 21 |
| #37 | `mep_2374-8265.11328-s001__scenario1` | `mep_2374-8265.11328-s001/scenario1` | `overlap` | 19 | 22 |
| #38 | `mep-12-10490-s001__scenario1` | `mep-12-10490-s001/scenario1` | `reviewer2` | — | 23 |
| #39 | `mededportal_9903__scenario8` | `mededportal_9903/scenario8` | `reviewer1` | 20 | — |
| #40 | `mep_2374-8265.10957-s001__scenario1` | `mep_2374-8265.10957-s001/scenario1` | `reviewer1` | 21 | — |
| #41 | `mep_2374-8265.11120-s001__scenario8` | `mep_2374-8265.11120-s001/scenario8` | `reviewer2` | — | 24 |
| #42 | `mep_2374-8265.11047-s001__scenario3` | `mep_2374-8265.11047-s001/scenario3` | `reviewer2` | — | 25 |
| #43 | `mep-13-10640-s001__scenario2` | `mep-13-10640-s001/scenario2` | `reviewer2` | — | 26 |
| #44 | `mededportal_9717__scenario1` | `mededportal_9717/scenario1` | `reviewer1` | 22 | — |
| #45 | `mededportal_10205__scenario3` | `mededportal_10205/scenario3` | `overlap` | 23 | 27 |
| #46 | `mep-12-10488-s001__scenario1` | `mep-12-10488-s001/scenario1` | `reviewer1` | 24 | — |
| #47 | `mep-14-10773-s001__scenario2` | `mep-14-10773-s001/scenario2` | `reviewer1` | 25 | — |
| #48 | `mep_2374-8265.11104-s001__scenario18` | `mep_2374-8265.11104-s001/scenario18` | `reviewer1` | 26 | — |
| #49 | `mep_2374-8265.11234-s001__scenario3` | `mep_2374-8265.11234-s001/scenario3` | `reviewer1` | 27 | — |
| #50 | `mep_2374-8265.11104-s001_1__scenario17` | `mep_2374-8265.11104-s001_1/scenario17` | `reviewer1` | 28 | — |
| #51 | `mededportal_9539__scenario1` | `mededportal_9539/scenario1` | `reviewer1` | 29 | — |
| #52 | `mededportal_145__scenario1` | `mededportal_145/scenario1` | `overlap` | 30 | 28 |
| #53 | `mededportal_10312__scenario1` | `mededportal_10312/scenario1` | `reviewer1` | 31 | — |
| #54 | `mededportal_9903__scenario1` | `mededportal_9903/scenario1` | `reviewer2` | — | 29 |
| #55 | `mep_2374-8265.11368-s001__scenario1` | `mep_2374-8265.11368-s001/scenario1` | `reviewer1` | 32 | — |
| #56 | `mep_2374-8265.11104-s001_1__scenario10` | `mep_2374-8265.11104-s001_1/scenario10` | `reviewer2` | — | 30 |
| #57 | `mep_2374-8265.10936-s001__scenario6` | `mep_2374-8265.10936-s001/scenario6` | `reviewer1` | 33 | — |
| #58 | `mededportal_5102__scenario1` | `mededportal_5102/scenario1` | `reviewer1` | 34 | — |
| #59 | `mededportal_10390__scenario1` | `mededportal_10390/scenario1` | `reviewer1` | 35 | — |
| #60 | `mep_2374-8265.11518-s001__scenario2` | `mep_2374-8265.11518-s001/scenario2` | `reviewer1` | 36 | — |
| #61 | `mep_2374-8265.11410-s001__scenario1` | `mep_2374-8265.11410-s001/scenario1` | `reviewer1` | 37 | — |
| #62 | `mededportal_9907__scenario4` | `mededportal_9907/scenario4` | `reviewer2` | — | 31 |
| #63 | `mededportal_9917__scenario1` | `mededportal_9917/scenario1` | `reviewer1` | 38 | — |
| #64 | `mededportal_10312__scenario2` | `mededportal_10312/scenario2` | `reviewer2` | — | 32 |
| #65 | `mep-12-10444-s001__scenario2` | `mep-12-10444-s001/scenario2` | `reviewer2` | — | 33 |
| #66 | `mep_2374-8265.11118-s001__scenario2` | `mep_2374-8265.11118-s001/scenario2` | `reviewer1` | 39 | — |
| #67 | `mededportal_10166__scenario3` | `mededportal_10166/scenario3` | `overlap` | 40 | 34 |
| #68 | `mededportal_9804__scenario1` | `mededportal_9804/scenario1` | `reviewer1` | 41 | — |
| #69 | `mep_2374-8265.10957-s001__scenario8` | `mep_2374-8265.10957-s001/scenario8` | `reviewer2` | — | 35 |
| #70 | `mep-12-10505-s001__scenario1` | `mep-12-10505-s001/scenario1` | `reviewer1` | 42 | — |
| #71 | `mep_2374-8265.11500-s001__scenario2` | `mep_2374-8265.11500-s001/scenario2` | `reviewer2` | — | 36 |
| #72 | `mep-13-10553-s001__scenario1` | `mep-13-10553-s001/scenario1` | `reviewer1` | 43 | — |
| #73 | `mededportal_9400__scenario1` | `mededportal_9400/scenario1` | `reviewer2` | — | 37 |
| #74 | `mededportal_8139__scenario3` | `mededportal_8139/scenario3` | `reviewer2` | — | 38 |
| #75 | `mep_2374-8265.10957-s001__scenario6` | `mep_2374-8265.10957-s001/scenario6` | `overlap` | 44 | 39 |
| #76 | `mep_2374-8265.11163-s001__scenario4` | `mep_2374-8265.11163-s001/scenario4` | `reviewer1` | 45 | — |
| #77 | `mededportal_9856__scenario2` | `mededportal_9856/scenario2` | `reviewer2` | — | 40 |
| #78 | `mededportal_10256__scenario2` | `mededportal_10256/scenario2` | `reviewer1` | 46 | — |
| #79 | `mededportal_1075__scenario4` | `mededportal_1075/scenario4` | `reviewer2` | — | 41 |
| #80 | `mededportal_9218__scenario2` | `mededportal_9218/scenario2` | `reviewer1` | 47 | — |
| #81 | `mep-15-10811-s001__scenario1` | `mep-15-10811-s001/scenario1` | `reviewer2` | — | 42 |
| #82 | `mep_2374-8265.11104-s001_1__scenario14` | `mep_2374-8265.11104-s001_1/scenario14` | `reviewer1` | 48 | — |
| #83 | `mep_2374-8265.11382-s001__scenario1` | `mep_2374-8265.11382-s001/scenario1` | `reviewer2` | — | 43 |
| #84 | `mep-15-10826-s001__scenario1` | `mep-15-10826-s001/scenario1` | `reviewer2` | — | 44 |
| #85 | `mededportal_1075__scenario2` | `mededportal_1075/scenario2` | `reviewer1` | 49 | — |
| #86 | `mep_2374-8265.11264-s001__scenario4` | `mep_2374-8265.11264-s001/scenario4` | `reviewer2` | — | 45 |
| #87 | `mep_2374-8265.11163-s001__scenario3` | `mep_2374-8265.11163-s001/scenario3` | `reviewer2` | — | 46 |
| #88 | `mededportal_9903__scenario9` | `mededportal_9903/scenario9` | `reviewer1` | 50 | — |
| #89 | `mep_2374-8265.11355-s001__scenario1` | `mep_2374-8265.11355-s001/scenario1` | `reviewer2` | — | 47 |
| #90 | `mep_2374-8265.10873-s001__scenario3` | `mep_2374-8265.10873-s001/scenario3` | `overlap` | 51 | 48 |
| #91 | `mededportal_9383__scenario1` | `mededportal_9383/scenario1` | `overlap` | 52 | 49 |
| #92 | `mededportal_9089__scenario3` | `mededportal_9089/scenario3` | `reviewer2` | — | 50 |
| #93 | `mep_2374-8265.11104-s001__scenario14` | `mep_2374-8265.11104-s001/scenario14` | `reviewer2` | — | 51 |
| #94 | `mep_2374-8265.11568-s001__scenario1` | `mep_2374-8265.11568-s001/scenario1` | `reviewer2` | — | 52 |
| #95 | `mededportal_10257__scenario1` | `mededportal_10257/scenario1` | `reviewer2` | — | 53 |
| #96 | `mep_2374-8265.10957-s001__scenario5` | `mep_2374-8265.10957-s001/scenario5` | `reviewer1` | 53 | — |
| #97 | `mep-12-10505-s001__scenario2` | `mep-12-10505-s001/scenario2` | `reviewer2` | — | 54 |
| #98 | `mep-12-10518-s001__scenario2` | `mep-12-10518-s001/scenario2` | `reviewer1` | 54 | — |
| #99 | `mep_2374-8265.11348-s001__scenario2` | `mep_2374-8265.11348-s001/scenario2` | `reviewer1` | 55 | — |
| #100 | `mep_2374-8265.11111-s001__scenario1` | `mep_2374-8265.11111-s001/scenario1` | `reviewer2` | — | 55 |
