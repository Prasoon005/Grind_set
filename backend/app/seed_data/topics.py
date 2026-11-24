"""Topic taxonomy, platform tag -> topic maps, and seed companies.

A problem tagged with a sub-pattern is always also tagged with its parent topic
(see problem_service.with_ancestors), so a parent topic's count is a plain count.
"""

# (slug, name, icon, description, children[(slug, name, description)])
TOPICS: list[tuple[str, str, str, str, list[tuple[str, str, str]]]] = [
    ("arrays", "Arrays & Hashing", "brackets", "The warm-up for everything: counting, hashing, prefix sums.", [
        ("hashing", "Hashing", "Hash maps and sets for O(1) lookups."),
        ("prefix-sum", "Prefix Sum", "Range sums and subarray counts in O(1)."),
        ("matrix", "Matrix", "2D traversal, rotation and spiral order."),
    ]),
    ("two-pointers", "Two Pointers", "arrows", "Sorted input + pair or partition? Walk from both ends.", []),
    ("sliding-window", "Sliding Window", "window", "Contiguous subarray or substring with a constraint.", []),
    ("binary-search", "Binary Search", "search", "Halve the search space, on arrays or on the answer.", [
        ("bs-on-array", "On Sorted Arrays", "Classic, rotated and 2D searches."),
        ("bs-on-answer", "On the Answer", "Minimum/maximum value that works."),
    ]),
    ("strings", "Strings", "quote", "Parsing, palindromes and pattern matching.", [
        ("string-matching", "Pattern Matching", "KMP, Z-function, rolling hash."),
        ("palindromes", "Palindromes", "Expand around centre, Manacher."),
    ]),
    ("linked-list", "Linked List", "link", "Pointer juggling: reverse, merge, fast and slow.", []),
    ("stack-queue", "Stacks & Queues", "layers", "LIFO/FIFO tricks for parsing and nearest-greater problems.", [
        ("monotonic-stack", "Monotonic Stack", "Next greater/smaller, histogram, sliding max."),
    ]),
    ("recursion-backtracking", "Recursion & Backtracking", "undo", "Try, recurse, undo: subsets, permutations, boards.", []),
    ("trees", "Binary Trees", "tree", "DFS/BFS on trees, views, LCA, construction.", [
        ("tree-traversal", "Traversals & Views", "Pre/in/post order, level order, views."),
        ("bst", "Binary Search Trees", "Ordered trees: validate, search, kth element."),
    ]),
    ("heaps", "Heaps", "triangle", "Priority queues for top-k, scheduling and streams.", []),
    ("greedy", "Greedy", "zap", "Locally best choice that is provably globally best.", [
        ("intervals", "Intervals", "Merge, insert and schedule ranges."),
    ]),
    ("graphs", "Graphs", "network", "Model it as nodes and edges, then traverse.", [
        ("bfs-dfs", "BFS / DFS", "Islands, flood fill, connected components."),
        ("shortest-paths", "Shortest Paths", "Dijkstra, Bellman-Ford, 0-1 BFS."),
        ("topo-sort", "Topological Sort", "Ordering with dependencies, cycle detection."),
        ("dsu", "Disjoint Set Union", "Union-find for connectivity."),
        ("mst", "Minimum Spanning Tree", "Kruskal and Prim."),
    ]),
    ("dp", "Dynamic Programming", "grid", "Overlapping subproblems: recursion, memo, table.", [
        ("dp-1d", "1D DP", "Linear states: stairs, robbers, decode ways."),
        ("dp-2d", "2D / Grid DP", "Paths and costs on grids."),
        ("knapsack", "Knapsack", "Pick or skip with a capacity: subset sum, coin change."),
        ("lis", "LIS", "Longest increasing subsequence and its family."),
        ("dp-strings", "DP on Strings", "LCS, edit distance, matching."),
        ("partition-dp", "Partition DP", "Matrix chain, burst balloons, cutting."),
        ("dp-trees", "DP on Trees", "States per node: max path, robber III."),
        ("bitmask-dp", "Bitmask DP", "Subsets as states: TSP, assignments."),
    ]),
    ("tries", "Tries", "text", "Prefix trees for word search and autocomplete.", []),
    ("bit-manipulation", "Bit Manipulation", "binary", "XOR tricks, masks and counting bits.", []),
    ("math", "Math & Number Theory", "sigma", "Primes, GCD, modular arithmetic, combinatorics.", []),
    ("sorting", "Sorting & Searching", "sort", "Sort first, then the problem gets easy.", []),
    ("range-queries", "Range Queries", "ruler", "Segment trees and Fenwick trees.", [
        ("segment-tree", "Segment Tree", "Range queries with point/range updates."),
        ("fenwick", "Fenwick Tree", "Prefix sums with updates in O(log n)."),
    ]),
]

# LeetCode topicTag slug -> topic slug
LC_TAG_MAP: dict[str, str] = {
    "array": "arrays",
    "hash-table": "hashing",
    "counting": "hashing",
    "prefix-sum": "prefix-sum",
    "matrix": "matrix",
    "two-pointers": "two-pointers",
    "sliding-window": "sliding-window",
    "binary-search": "binary-search",
    "string": "strings",
    "string-matching": "string-matching",
    "rolling-hash": "string-matching",
    "linked-list": "linked-list",
    "doubly-linked-list": "linked-list",
    "stack": "stack-queue",
    "queue": "stack-queue",
    "monotonic-stack": "monotonic-stack",
    "monotonic-queue": "monotonic-stack",
    "backtracking": "recursion-backtracking",
    "recursion": "recursion-backtracking",
    "tree": "trees",
    "binary-tree": "trees",
    "binary-search-tree": "bst",
    "heap-priority-queue": "heaps",
    "greedy": "greedy",
    "graph": "graphs",
    "breadth-first-search": "bfs-dfs",  # skipped for tree problems
    "depth-first-search": "bfs-dfs",  # skipped for tree problems
    "shortest-path": "shortest-paths",
    "topological-sort": "topo-sort",
    "union-find": "dsu",
    "minimum-spanning-tree": "mst",
    "dynamic-programming": "dp",
    "memoization": "dp",
    "bitmask": "bit-manipulation",  # -> bitmask-dp when also DP
    "trie": "tries",
    "bit-manipulation": "bit-manipulation",
    "math": "math",
    "number-theory": "math",
    "combinatorics": "math",
    "geometry": "math",
    "sorting": "sorting",
    "segment-tree": "segment-tree",
    "binary-indexed-tree": "fenwick",
}

# Codeforces tag -> topic slug
CF_TAG_MAP: dict[str, str] = {
    "dp": "dp",
    "greedy": "greedy",
    "graphs": "graphs",
    "dfs and similar": "bfs-dfs",  # skipped for tree problems
    "trees": "trees",
    "binary search": "binary-search",
    "two pointers": "two-pointers",
    "dsu": "dsu",
    "shortest paths": "shortest-paths",
    "strings": "strings",
    "string suffix structures": "string-matching",
    "hashing": "hashing",
    "math": "math",
    "number theory": "math",
    "combinatorics": "math",
    "probabilities": "math",
    "geometry": "math",
    "chinese remainder theorem": "math",
    "matrices": "math",
    "bitmasks": "bit-manipulation",  # -> bitmask-dp when also DP
    "sortings": "sorting",
}

# LeetCode official study plans: (plan slug, list slug, source url)
LC_STUDY_PLANS: list[tuple[str, str]] = [
    ("leetcode-75", "https://leetcode.com/studyplan/leetcode-75/"),
    ("top-interview-150", "https://leetcode.com/studyplan/top-interview-150/"),
    ("top-100-liked", "https://leetcode.com/studyplan/top-100-liked/"),
]

# Study-plan group name -> topic slugs
LC_PLAN_GROUP_MAP: dict[str, list[str]] = {
    "Array / String": ["arrays"],
    "Two Pointers": ["two-pointers"],
    "Sliding Window": ["sliding-window"],
    "Matrix": ["matrix"],
    "Hashmap": ["hashing"],
    "Hash Map / Set": ["hashing"],
    "Hashing": ["hashing"],
    "Prefix Sum": ["prefix-sum"],
    "Intervals": ["intervals"],
    "Stack": ["stack-queue"],
    "Queue": ["stack-queue"],
    "Monotonic Stack": ["monotonic-stack"],
    "Linked List": ["linked-list"],
    "Linked Lists": ["linked-list"],
    "Binary Tree General": ["trees"],
    "Binary Tree": ["trees"],
    "Binary Tree BFS": ["tree-traversal"],
    "Binary Tree - DFS": ["tree-traversal"],
    "Binary Tree - BFS": ["tree-traversal"],
    "Binary Search Tree": ["bst"],
    "Graph General": ["bfs-dfs"],
    "Graph": ["graphs"],
    "Graph BFS": ["bfs-dfs"],
    "Graphs - DFS": ["bfs-dfs"],
    "Graphs - BFS": ["bfs-dfs"],
    "Trie": ["tries"],
    "Backtracking": ["recursion-backtracking"],
    "Divide & Conquer": ["recursion-backtracking"],
    "Kadane's Algorithm": ["dp-1d"],
    "Binary Search": ["binary-search"],
    "Heap": ["heaps"],
    "Heap / Priority Queue": ["heaps"],
    "Bit Manipulation": ["bit-manipulation"],
    "Math": ["math"],
    "1D DP": ["dp-1d"],
    "DP - 1D": ["dp-1d"],
    "Multidimensional DP": ["dp-2d"],
    "DP - Multidimensional": ["dp-2d"],
    "Dynamic Programming": ["dp"],
    "Greedy": ["greedy"],
}

# CSES problem-set section -> topic slug
CSES_SECTION_MAP: dict[str, str] = {
    "Sorting and Searching": "sorting",
    "Dynamic Programming": "dp",
    "Graph Algorithms": "graphs",
    "Range Queries": "range-queries",
    "Tree Algorithms": "trees",
    "Mathematics": "math",
    "String Algorithms": "strings",
    "Geometry": "math",
}

# (slug, display name, tier, dataset file prefix in the company-wise repo or None)
COMPANIES: list[tuple[str, str, str, str | None]] = [
    ("amazon", "Amazon", "product", "amazon"),
    ("google", "Google", "product", "google"),
    ("microsoft", "Microsoft", "product", "microsoft"),
    ("meta", "Meta", "product", "facebook"),
    ("apple", "Apple", "product", "apple"),
    ("adobe", "Adobe", "product", "adobe"),
    ("uber", "Uber", "product", "uber"),
    ("bloomberg", "Bloomberg", "product", "bloomberg"),
    ("goldman-sachs", "Goldman Sachs", "product", "goldman-sachs"),
    ("flipkart", "Flipkart", "product", "flipkart"),
    ("oracle", "Oracle", "product", "oracle"),
    ("salesforce", "Salesforce", "product", "salesforce"),
    ("linkedin", "LinkedIn", "product", "linkedin"),
    ("netflix", "Netflix", "product", "netflix"),
    ("paypal", "PayPal", "product", "paypal"),
    ("walmart", "Walmart", "product", "walmart"),
    ("atlassian", "Atlassian", "product", "atlassian"),
    ("airbnb", "Airbnb", "product", "airbnb"),
    ("twitter", "Twitter (X)", "product", "twitter"),
    ("cisco", "Cisco", "product", "cisco"),
    ("samsung", "Samsung", "product", "samsung"),
    ("vmware", "VMware", "product", "vmware"),
    ("intuit", "Intuit", "product", "intuit"),
    ("nvidia", "Nvidia", "product", "nvidia"),
    ("de-shaw", "D. E. Shaw", "product", "de-shaw"),
    ("jpmorgan", "JPMorgan", "product", "jpmorgan"),
    ("morgan-stanley", "Morgan Stanley", "product", "morgan-stanley"),
    ("visa", "Visa", "product", "visa"),
    ("zoho", "Zoho", "product", "zoho"),
    ("paytm", "Paytm", "startup", "paytm"),
    ("swiggy", "Swiggy", "startup", None),
    ("tcs", "TCS", "service", None),
    ("infosys", "Infosys", "service", None),
    ("wipro", "Wipro", "service", None),
    ("accenture", "Accenture", "service", None),
    ("capgemini", "Capgemini", "service", None),
    ("deloitte", "Deloitte", "service", None),
    ("cognizant", "Cognizant", "service", None),
]
