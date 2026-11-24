"""Default template vault every user starts with (they can edit or delete them)."""

from app.models.enums import Language

CPP = Language.cpp
PY = Language.python
JAVA = Language.java

DEFAULT_TEMPLATES: list[tuple[str, str, Language, str, str]] = [
    ("Disjoint Set Union", "dsu", CPP, "Union by size + path compression", r"""struct DSU {
    vector<int> p, sz;
    DSU(int n) : p(n), sz(n, 1) { iota(p.begin(), p.end(), 0); }
    int find(int x) { return p[x] == x ? x : p[x] = find(p[x]); }
    bool unite(int a, int b) {
        a = find(a), b = find(b);
        if (a == b) return false;
        if (sz[a] < sz[b]) swap(a, b);
        p[b] = a, sz[a] += sz[b];
        return true;
    }
};"""),
    ("Segment Tree (sum)", "segtree", CPP, "Point update, range sum query, 0-indexed [l, r]", r"""struct SegTree {
    int n; vector<long long> t;
    SegTree(int n) : n(n), t(4 * n, 0) {}
    void update(int node, int l, int r, int idx, long long val) {
        if (l == r) { t[node] = val; return; }
        int m = (l + r) / 2;
        if (idx <= m) update(2 * node, l, m, idx, val);
        else update(2 * node + 1, m + 1, r, idx, val);
        t[node] = t[2 * node] + t[2 * node + 1];
    }
    long long query(int node, int l, int r, int ql, int qr) {
        if (qr < l || r < ql) return 0;
        if (ql <= l && r <= qr) return t[node];
        int m = (l + r) / 2;
        return query(2 * node, l, m, ql, qr) + query(2 * node + 1, m + 1, r, ql, qr);
    }
    void update(int idx, long long val) { update(1, 0, n - 1, idx, val); }
    long long query(int l, int r) { return query(1, 0, n - 1, l, r); }
};"""),
    ("Dijkstra", "dijkstra", CPP, "adj[u] = {v, w}; returns dist from src", r"""vector<long long> dijkstra(int src, const vector<vector<pair<int, int>>>& adj) {
    const long long INF = LLONG_MAX;
    vector<long long> dist(adj.size(), INF);
    priority_queue<pair<long long, int>, vector<pair<long long, int>>, greater<>> pq;
    dist[src] = 0;
    pq.push({0, src});
    while (!pq.empty()) {
        auto [d, u] = pq.top(); pq.pop();
        if (d > dist[u]) continue;
        for (auto [v, w] : adj[u]) {
            if (dist[u] + w < dist[v]) {
                dist[v] = dist[u] + w;
                pq.push({dist[v], v});
            }
        }
    }
    return dist;
}"""),
    ("BFS on grid", "bfsgrid", CPP, "4-directional BFS from (sr, sc); -1 = unreachable", r"""int dr[] = {-1, 1, 0, 0}, dc[] = {0, 0, -1, 1};
vector<vector<int>> bfsGrid(const vector<string>& g, int sr, int sc) {
    int R = g.size(), C = g[0].size();
    vector<vector<int>> dist(R, vector<int>(C, -1));
    queue<pair<int, int>> q;
    dist[sr][sc] = 0; q.push({sr, sc});
    while (!q.empty()) {
        auto [r, c] = q.front(); q.pop();
        for (int k = 0; k < 4; k++) {
            int nr = r + dr[k], nc = c + dc[k];
            if (nr < 0 || nc < 0 || nr >= R || nc >= C || g[nr][nc] == '#' || dist[nr][nc] != -1) continue;
            dist[nr][nc] = dist[r][c] + 1;
            q.push({nr, nc});
        }
    }
    return dist;
}"""),
    ("Trie", "trie", CPP, "Lowercase a-z insert / search / startsWith", r"""struct Trie {
    struct Node { int nxt[26]; bool end = false; Node() { memset(nxt, -1, sizeof nxt); } };
    vector<Node> t{Node()};
    void insert(const string& s) {
        int u = 0;
        for (char ch : s) {
            int c = ch - 'a';
            if (t[u].nxt[c] == -1) { t[u].nxt[c] = t.size(); t.emplace_back(); }
            u = t[u].nxt[c];
        }
        t[u].end = true;
    }
    int walk(const string& s) {
        int u = 0;
        for (char ch : s) { u = t[u].nxt[ch - 'a']; if (u == -1) return -1; }
        return u;
    }
    bool search(const string& s) { int u = walk(s); return u != -1 && t[u].end; }
    bool startsWith(const string& s) { return walk(s) != -1; }
};"""),
    ("Disjoint Set Union", "dsu", PY, "Union by size + path compression", r"""class DSU:
    def __init__(self, n):
        self.p = list(range(n))
        self.sz = [1] * n

    def find(self, x):
        while self.p[x] != x:
            self.p[x] = self.p[self.p[x]]
            x = self.p[x]
        return x

    def unite(self, a, b):
        a, b = self.find(a), self.find(b)
        if a == b:
            return False
        if self.sz[a] < self.sz[b]:
            a, b = b, a
        self.p[b] = a
        self.sz[a] += self.sz[b]
        return True"""),
    ("Dijkstra", "dijkstra", PY, "adj[u] = [(v, w)]; returns dist from src", r"""import heapq

def dijkstra(src, adj):
    dist = [float("inf")] * len(adj)
    dist[src] = 0
    pq = [(0, src)]
    while pq:
        d, u = heapq.heappop(pq)
        if d > dist[u]:
            continue
        for v, w in adj[u]:
            if d + w < dist[v]:
                dist[v] = d + w
                heapq.heappush(pq, (dist[v], v))
    return dist"""),
    ("BFS on grid", "bfsgrid", PY, "4-directional BFS from (sr, sc); -1 = unreachable", r"""from collections import deque

def bfs_grid(g, sr, sc):
    R, C = len(g), len(g[0])
    dist = [[-1] * C for _ in range(R)]
    dist[sr][sc] = 0
    q = deque([(sr, sc)])
    while q:
        r, c = q.popleft()
        for dr, dc in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            nr, nc = r + dr, c + dc
            if 0 <= nr < R and 0 <= nc < C and g[nr][nc] != "#" and dist[nr][nc] == -1:
                dist[nr][nc] = dist[r][c] + 1
                q.append((nr, nc))
    return dist"""),
    ("Disjoint Set Union", "dsu", JAVA, "Union by size + path compression", r"""class DSU {
    int[] p, sz;
    DSU(int n) { p = new int[n]; sz = new int[n]; for (int i = 0; i < n; i++) { p[i] = i; sz[i] = 1; } }
    int find(int x) { return p[x] == x ? x : (p[x] = find(p[x])); }
    boolean unite(int a, int b) {
        a = find(a); b = find(b);
        if (a == b) return false;
        if (sz[a] < sz[b]) { int t = a; a = b; b = t; }
        p[b] = a; sz[a] += sz[b];
        return true;
    }
}"""),
]
