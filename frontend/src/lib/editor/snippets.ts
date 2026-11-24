/**
 * Editor intelligence (spec Module 3):
 * - SNIPPETS: short prefixes that expand to DSA boilerplate (pq -> min-heap, um -> unordered_map, bs -> binary search...)
 * - HOVER_DOCS: STL / Collections / Python method syntax + complexity shown on hover.
 * - BOILERPLATE: starting code per language.
 */
export type EditorLang = "cpp" | "java" | "python";

export const MONACO_LANG: Record<EditorLang, string> = { cpp: "cpp", java: "java", python: "python" };

export const BOILERPLATE: Record<EditorLang, string> = {
  cpp: `#include <bits/stdc++.h>
using namespace std;

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);

    int n;
    cin >> n;
    cout << n << "\\n";
    return 0;
}
`,
  java: `import java.util.*;
import java.io.*;

public class Main {
    public static void main(String[] args) throws IOException {
        BufferedReader br = new BufferedReader(new InputStreamReader(System.in));
        int n = Integer.parseInt(br.readLine().trim());
        System.out.println(n);
    }
}
`,
  python: `import sys
input = sys.stdin.readline


def main():
    n = int(input())
    print(n)


main()
`,
};

export type Snippet = { prefix: string; label: string; body: string };

export const SNIPPETS: Record<EditorLang, Snippet[]> = {
  cpp: [
    { prefix: "pq", label: "min-heap priority_queue", body: "priority_queue<${1:int}, vector<${1:int}>, greater<${1:int}>> ${2:pq};" },
    { prefix: "pqmax", label: "max-heap priority_queue", body: "priority_queue<${1:int}> ${2:pq};" },
    { prefix: "um", label: "unordered_map", body: "unordered_map<${1:int}, ${2:int}> ${3:mp};" },
    { prefix: "us", label: "unordered_set", body: "unordered_set<${1:int}> ${2:st};" },
    { prefix: "vi", label: "vector<int>", body: "vector<int> ${1:a}(${2:n});" },
    { prefix: "vvi", label: "2D vector<int>", body: "vector<vector<int>> ${1:g}(${2:n}, vector<int>(${3:m}, ${4:0}));" },
    { prefix: "adj", label: "adjacency list", body: "vector<vector<int>> adj(${1:n});\nfor (int i = 0; i < ${2:m}; i++) {\n    int u, v; cin >> u >> v;\n    adj[u].push_back(v);\n    adj[v].push_back(u);\n}" },
    { prefix: "fori", label: "for loop 0..n-1", body: "for (int ${1:i} = 0; ${1:i} < ${2:n}; ${1:i}++) {\n    $0\n}" },
    { prefix: "forr", label: "reverse for loop", body: "for (int ${1:i} = ${2:n} - 1; ${1:i} >= 0; ${1:i}--) {\n    $0\n}" },
    { prefix: "bs", label: "binary search on answer", body: "long long lo = ${1:0}, hi = ${2:1e18}, ans = -1;\nwhile (lo <= hi) {\n    long long mid = lo + (hi - lo) / 2;\n    if (${3:check(mid)}) {\n        ans = mid;\n        hi = mid - 1;\n    } else {\n        lo = mid + 1;\n    }\n}" },
    { prefix: "lb", label: "lower_bound index", body: "int ${1:idx} = lower_bound(${2:a}.begin(), ${2:a}.end(), ${3:x}) - ${2:a}.begin();" },
    { prefix: "all", label: "v.begin(), v.end()", body: "${1:v}.begin(), ${1:v}.end()" },
    { prefix: "srt", label: "sort vector", body: "sort(${1:a}.begin(), ${1:a}.end());" },
    { prefix: "ll", label: "long long typedef", body: "using ll = long long;" },
    { prefix: "mod", label: "MOD constant", body: "const int MOD = 1e9 + 7;" },
    { prefix: "dirs", label: "4 directions", body: "int dr[] = {-1, 1, 0, 0}, dc[] = {0, 0, -1, 1};" },
    { prefix: "tc", label: "multiple test cases", body: "int t;\ncin >> t;\nwhile (t--) {\n    $0\n}" },
    { prefix: "fastio", label: "fast I/O", body: "ios::sync_with_stdio(false);\ncin.tie(nullptr);" },
  ],
  java: [
    { prefix: "pq", label: "min-heap PriorityQueue", body: "PriorityQueue<${1:Integer}> ${2:pq} = new PriorityQueue<>();" },
    { prefix: "pqmax", label: "max-heap PriorityQueue", body: "PriorityQueue<${1:Integer}> ${2:pq} = new PriorityQueue<>(Collections.reverseOrder());" },
    { prefix: "um", label: "HashMap", body: "Map<${1:Integer}, ${2:Integer}> ${3:mp} = new HashMap<>();" },
    { prefix: "us", label: "HashSet", body: "Set<${1:Integer}> ${2:st} = new HashSet<>();" },
    { prefix: "al", label: "ArrayList", body: "List<${1:Integer}> ${2:list} = new ArrayList<>();" },
    { prefix: "dq", label: "ArrayDeque", body: "Deque<${1:Integer}> ${2:dq} = new ArrayDeque<>();" },
    { prefix: "fori", label: "for loop 0..n-1", body: "for (int ${1:i} = 0; ${1:i} < ${2:n}; ${1:i}++) {\n    $0\n}" },
    { prefix: "bs", label: "binary search on answer", body: "long lo = ${1:0}, hi = ${2:(long) 1e18}, ans = -1;\nwhile (lo <= hi) {\n    long mid = lo + (hi - lo) / 2;\n    if (${3:check(mid)}) {\n        ans = mid;\n        hi = mid - 1;\n    } else {\n        lo = mid + 1;\n    }\n}" },
    { prefix: "srt", label: "sort array", body: "Arrays.sort(${1:a});" },
    { prefix: "mod", label: "MOD constant", body: "static final int MOD = 1_000_000_007;" },
  ],
  python: [
    { prefix: "pq", label: "min-heap (heapq)", body: "import heapq\n${1:pq} = []\nheapq.heappush(${1:pq}, ${2:x})" },
    { prefix: "pqmax", label: "max-heap (negate)", body: "import heapq\n${1:pq} = []\nheapq.heappush(${1:pq}, -${2:x})" },
    { prefix: "um", label: "defaultdict", body: "from collections import defaultdict\n${1:mp} = defaultdict(${2:int})" },
    { prefix: "cnt", label: "Counter", body: "from collections import Counter\n${1:cnt} = Counter(${2:a})" },
    { prefix: "dq", label: "deque", body: "from collections import deque\n${1:q} = deque([${2}])" },
    { prefix: "fori", label: "for i in range(n)", body: "for ${1:i} in range(${2:n}):\n    $0" },
    { prefix: "bs", label: "binary search on answer", body: "lo, hi, ans = ${1:0}, ${2:10**18}, -1\nwhile lo <= hi:\n    mid = (lo + hi) // 2\n    if ${3:check(mid)}:\n        ans = mid\n        hi = mid - 1\n    else:\n        lo = mid + 1" },
    { prefix: "lb", label: "bisect_left", body: "from bisect import bisect_left\n${1:idx} = bisect_left(${2:a}, ${3:x})" },
    { prefix: "rl", label: "read list of ints", body: "${1:a} = list(map(int, input().split()))" },
    { prefix: "memo", label: "lru_cache memo", body: "from functools import lru_cache\nsys.setrecursionlimit(10**6)\n\n@lru_cache(maxsize=None)\ndef ${1:dp}(${2:i}):\n    $0" },
    { prefix: "dirs", label: "4 directions", body: "DIRS = ((-1, 0), (1, 0), (0, -1), (0, 1))" },
    { prefix: "tc", label: "multiple test cases", body: "for _ in range(int(input())):\n    $0" },
  ],
};

/** word -> [signature, explanation with complexity] */
export const HOVER_DOCS: Record<EditorLang, Record<string, [string, string]>> = {
  cpp: {
    lower_bound: ["lower_bound(first, last, x)", "First element **>= x** in a sorted range. **O(log n)**. On `set`/`map` use the member `s.lower_bound(x)` (also O(log n)); `std::lower_bound` on a set is O(n)."],
    upper_bound: ["upper_bound(first, last, x)", "First element **> x** in a sorted range. **O(log n)**."],
    binary_search: ["binary_search(first, last, x) -> bool", "Whether x exists in a sorted range. **O(log n)**."],
    sort: ["sort(first, last[, cmp])", "Introsort. **O(n log n)**. Comparator must be a strict weak ordering (`<`, never `<=`)."],
    stable_sort: ["stable_sort(first, last[, cmp])", "Keeps equal elements in order. **O(n log n)**."],
    reverse: ["reverse(first, last)", "**O(n)**."],
    accumulate: ["accumulate(first, last, init)", "Sum. **O(n)**. Use `0LL` as init to avoid int overflow."],
    max_element: ["max_element(first, last) -> iterator", "**O(n)**. Dereference with `*`."],
    min_element: ["min_element(first, last) -> iterator", "**O(n)**."],
    next_permutation: ["next_permutation(first, last) -> bool", "Next lexicographic permutation. **O(n)** per call; sort first to get all."],
    unique: ["unique(first, last) -> iterator", "Removes consecutive duplicates (sort first). **O(n)**. Follow with `v.erase(it, v.end())`."],
    iota: ["iota(first, last, start)", "Fills start, start+1, ... **O(n)**."],
    memset: ["memset(ptr, value, bytes)", "Byte-wise fill: only safe for 0 and -1 with ints. **O(n)**."],
    push_back: ["v.push_back(x)", "Amortized **O(1)**."],
    emplace_back: ["v.emplace_back(args...)", "Constructs in place. Amortized **O(1)**."],
    pop_back: ["v.pop_back()", "**O(1)**."],
    insert: ["c.insert(...)", "`set/map`: **O(log n)**. `unordered_*`: avg **O(1)**. `vector` (middle): **O(n)**."],
    erase: ["c.erase(...)", "`set/map`: **O(log n)**. `unordered_*`: avg **O(1)**. `vector`: **O(n)**. On a multiset, `erase(x)` removes ALL copies; use `erase(s.find(x))` for one."],
    find: ["c.find(x)", "`set/map`: **O(log n)**. `unordered_*`: avg **O(1)**. `std::find` on vector/string: **O(n)**."],
    count: ["c.count(x)", "`set/map`: **O(log n)**; `unordered_*`: avg **O(1)**; multiset: O(log n + k)."],
    priority_queue: ["priority_queue<T, vector<T>, Cmp>", "Max-heap by default. `greater<T>` makes a min-heap. push/pop **O(log n)**, top **O(1)**."],
    push: ["q.push(x)", "`priority_queue`: **O(log n)**. `queue/stack`: **O(1)**."],
    pop: ["q.pop()", "`priority_queue`: **O(log n)**. `queue/stack`: **O(1)**. Returns void: read `top()`/`front()` first."],
    top: ["pq.top() / st.top()", "**O(1)**. Undefined on an empty container."],
    front: ["q.front()", "**O(1)**."],
    unordered_map: ["unordered_map<K, V>", "Hash map: avg **O(1)**, worst O(n). Can be hacked on Codeforces; `map` is O(log n) and safe."],
    map: ["map<K, V>", "Red-black tree: **O(log n)** ops, keys sorted. `mp[k]` inserts a default if missing."],
    set: ["set<T>", "Sorted unique keys: **O(log n)** insert/erase/find; `s.lower_bound(x)` O(log n)."],
    multiset: ["multiset<T>", "Sorted with duplicates: **O(log n)** ops."],
    substr: ["s.substr(pos, len)", "Copies: **O(len)**. Inside a loop this can make code O(n²)."],
    to_string: ["to_string(x)", "**O(digits)**."],
    stoi: ["stoi(s)", "String to int. **O(len)**. Use `stoll` for long long."],
    __builtin_popcount: ["__builtin_popcount(x)", "Number of set bits, **O(1)**. `__builtin_popcountll` for long long."],
    gcd: ["gcd(a, b)", "**O(log min(a, b))**. C++17 `<numeric>`."],
    swap: ["swap(a, b)", "**O(1)** (containers swap in O(1) too)."],
  },
  java: {
    sort: ["Arrays.sort(a) / Collections.sort(list)", "**O(n log n)**. Primitive `int[]` uses dual-pivot quicksort (worst O(n²), can be hacked); `Integer[]`/lists use TimSort."],
    offer: ["pq.offer(x)", "PriorityQueue insert: **O(log n)**."],
    poll: ["pq.poll()", "Remove head: **O(log n)** for PriorityQueue, **O(1)** for ArrayDeque. Returns null if empty."],
    peek: ["pq.peek()", "**O(1)**."],
    put: ["map.put(k, v)", "HashMap avg **O(1)**; TreeMap **O(log n)**."],
    get: ["map.get(k) / list.get(i)", "HashMap avg **O(1)**; TreeMap O(log n); ArrayList **O(1)**; LinkedList O(n)."],
    getOrDefault: ["map.getOrDefault(k, d)", "avg **O(1)** for HashMap."],
    floorKey: ["treeMap.floorKey(k)", "Greatest key **<= k**. **O(log n)**."],
    ceilingKey: ["treeMap.ceilingKey(k)", "Smallest key **>= k**. **O(log n)**."],
    add: ["list.add(x) / set.add(x)", "ArrayList amortized **O(1)**; HashSet avg O(1); TreeSet O(log n)."],
    remove: ["list.remove(i) / set.remove(x)", "ArrayList **O(n)** (shifts); HashSet avg O(1); TreeSet O(log n)."],
    contains: ["c.contains(x)", "HashSet avg **O(1)**; TreeSet O(log n); **ArrayList O(n)**."],
    binarySearch: ["Arrays.binarySearch(a, x)", "**O(log n)** on a sorted array; returns -(insertion point) - 1 if missing."],
  },
  python: {
    heappush: ["heapq.heappush(heap, x)", "**O(log n)**. Min-heap; push `-x` for a max-heap."],
    heappop: ["heapq.heappop(heap)", "**O(log n)**. Smallest item."],
    heapify: ["heapq.heapify(list)", "**O(n)** in place."],
    bisect_left: ["bisect.bisect_left(a, x)", "First index with a[i] >= x. **O(log n)**."],
    bisect_right: ["bisect.bisect_right(a, x)", "First index with a[i] > x. **O(log n)**."],
    sorted: ["sorted(iterable, key=None, reverse=False)", "New list. **O(n log n)** (TimSort, stable)."],
    sort: ["list.sort(key=None, reverse=False)", "In place. **O(n log n)**."],
    append: ["list.append(x)", "Amortized **O(1)**."],
    pop: ["list.pop([i])", "`pop()` **O(1)**; `pop(0)` is **O(n)**: use `deque.popleft()`."],
    popleft: ["deque.popleft()", "**O(1)**."],
    appendleft: ["deque.appendleft(x)", "**O(1)**."],
    insert: ["list.insert(i, x)", "**O(n)**."],
    deque: ["collections.deque", "O(1) append/pop at both ends; O(n) indexing in the middle."],
    Counter: ["collections.Counter(iterable)", "Frequency map. Build **O(n)**; `most_common(k)` O(n log k)."],
    defaultdict: ["collections.defaultdict(factory)", "Dict with a default; avg **O(1)** ops."],
    lru_cache: ["functools.lru_cache(maxsize=None)", "Memoises a function. Set `sys.setrecursionlimit` for deep recursion."],
    setrecursionlimit: ["sys.setrecursionlimit(n)", "Default is 1000. Deep DFS needs this (and may still overflow the C stack)."],
    join: ["sep.join(iterable)", "**O(total length)**. Use it instead of `+=` in a loop (O(n²))."],
    index: ["list.index(x)", "**O(n)** linear search."],
    count: ["list.count(x)", "**O(n)**."],
  },
};
