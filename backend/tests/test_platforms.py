import pytest

from app.models.enums import Platform
from app.services.platforms import UnsupportedLink, normalise_title, parse_problem_url
from app.services.problem_service import topics_for_problem


@pytest.mark.parametrize(
    "raw, platform, url, ext",
    [
        ("https://leetcode.com/problems/Two-Sum/description/?envType=x", Platform.leetcode, "https://leetcode.com/problems/two-sum/", "two-sum"),
        ("leetcode.com/problems/two-sum", Platform.leetcode, "https://leetcode.com/problems/two-sum/", "two-sum"),
        ("https://codeforces.com/contest/1520/problem/a", Platform.codeforces, "https://codeforces.com/problemset/problem/1520/A", "1520A"),
        ("https://codeforces.com/problemset/problem/4/A", Platform.codeforces, "https://codeforces.com/problemset/problem/4/A", "4A"),
        ("https://cses.fi/problemset/task/1068/", Platform.cses, "https://cses.fi/problemset/task/1068", "1068"),
        ("https://www.geeksforgeeks.org/problems/kadanes-algorithm-1587115620/1?page=1", Platform.gfg, "https://www.geeksforgeeks.org/problems/kadanes-algorithm-1587115620/1", "kadanes-algorithm-1587115620"),
        ("https://www.naukri.com/code360/problems/reverse-the-array_1262298", Platform.codingninjas, "https://www.naukri.com/code360/problems/reverse-the-array_1262298", "reverse-the-array_1262298"),
        ("https://www.codechef.com/problems/flow001", Platform.codechef, "https://www.codechef.com/problems/FLOW001", "FLOW001"),
        ("https://www.interviewbit.com/problems/max-sum-contiguous-subarray/", Platform.interviewbit, "https://www.interviewbit.com/problems/max-sum-contiguous-subarray/", "max-sum-contiguous-subarray"),
    ],
)
def test_parse_problem_url(raw, platform, url, ext):
    p = parse_problem_url(raw)
    assert (p.platform, p.url, p.external_id) == (platform, url, ext)


def test_gfg_title_from_slug_drops_numeric_suffix():
    assert parse_problem_url("https://www.geeksforgeeks.org/problems/kadanes-algorithm-1587115620/1").slug_title == "Kadanes Algorithm"


def test_unsupported_link():
    with pytest.raises(UnsupportedLink):
        parse_problem_url("https://example.com/problems/x")


def test_normalise_title():
    assert normalise_title("The Two-Sum Problem") == normalise_title("two sum")
    assert normalise_title("Trapping Rain Water") != normalise_title("Trapping Rain Water II")


def test_topic_inference():
    # BFS on a tree belongs to Trees, not Graphs
    t = topics_for_problem(Platform.leetcode, "Binary Tree Level Order Traversal", ["tree", "breadth-first-search", "binary-tree"])
    assert "trees" in t and "tree-traversal" in t and "bfs-dfs" not in t
    # DP sub-patterns
    assert "lis" in topics_for_problem(Platform.leetcode, "Longest Increasing Subsequence", ["array", "dynamic-programming"])
    assert "knapsack" in topics_for_problem(Platform.leetcode, "Coin Change II", ["array", "dynamic-programming"])
    assert "dp-trees" in topics_for_problem(Platform.leetcode, "House Robber III", ["tree", "dynamic-programming", "binary-tree"])
    assert "bitmask-dp" in topics_for_problem(Platform.codeforces, "Some Problem", ["dp", "bitmasks"])
    # Binary search on the answer vs on arrays
    assert "bs-on-answer" in topics_for_problem(Platform.leetcode, "Koko Eating Bananas", ["array", "binary-search"])
    assert "bs-on-array" in topics_for_problem(Platform.leetcode, "Search in Rotated Sorted Array", ["array", "binary-search"])
