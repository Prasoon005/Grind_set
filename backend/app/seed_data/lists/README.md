# Extra curated lists

Drop a JSON file here (for example Striver A2Z or Love Babbar 450) and run `python -m app.seed lists`.

```json
{
  "slug": "striver-a2z",
  "name": "Striver A2Z DSA",
  "source_url": "https://takeuforward.org/strivers-a2z-dsa-course/strivers-a2z-dsa-course-sheet-2",
  "items": [
    { "url": "https://leetcode.com/problems/two-sum/", "topics": ["arrays", "hashing"] }
  ]
}
```

- `url` can be from any supported platform; it must already exist in the bank (import LeetCode/Codeforces/CSES first).
- Items rank first on topic ladders, in file order.
- Links and titles only, never problem statements.
