import math, typing

#used by interface to cancel algorithm prematurely
CANCEL_FLAG: bool = False 

Vec = tuple[float, float, float]
VecSpace = dict[Vec, Vec]

Adjacents: tuple[Vec, Vec, Vec, Vec, Vec, Vec] = (
    (0, 0, -1), (0, 0, 1),
    (0, -1, 0), (0, 1, 0),
    (-1, 0, 0), (1, 0, 0),
)

#simple vector operations

def VecAdd(a: Vec, b: Vec) -> Vec:
    return a[0] + b[0], a[1] + b[1], a[2] + b[2]
def VecSub(a: Vec, b: Vec) -> Vec:
    return a[0] - b[0], a[1] - b[1], a[2] - b[2]
def VecNeg(a: Vec) -> Vec:
    return -a[0], -a[1], -a[2]
def VecDot(a: Vec, b: Vec) -> float:
    return a[0]*b[0] + a[1]*b[1] + a[2]*b[2]

"""
Calculates the center of mass when provided with a hashmap of coordinates.
Optionally include an additional list of coordinates not already included in the hashmap.
"""
def CoM(hash: dict[Vec, typing.Any], add: list[Vec]=[]) -> Vec:
    x, y, z = 0, 0, 0
    c: int = 0
    for pos in hash:
        x += pos[0]
        y += pos[1]
        z += pos[2]
        c += 1
    for pos in add:
        if pos not in hash:
            x += pos[0]
            y += pos[1]
            z += pos[2]
            c += 1
    return (x / c, y / c, z / c)

"""
Words should all be uppercase; duplicate words are ignored.
Size will automatically grow if the algorithm was unable to fit all input words.
Priority words are evaluated first in arbitrary order and placed at spots to intentionally cause imbalance.
Every other word are sorted by length, starting with the longest, and placed to maximize balance.
Can optionally provide with a bias value to favor making intersections of words over balancing.
Returns two hashmaps and a vector:
- The letter occupying every voxel on the surface of the cube
- A list of voxels that are occupied by each word
- The center of mass of the finished cube
"""
def Generate(
    words: set[str],
    priority: set[str] = set(),
    *,
    intersectionBias: float = 0,
    size: int = 3
) -> tuple[dict[Vec, str], dict[str, list[Vec]], Vec, int]:

    global CANCEL_FLAG

    all_words = words | priority
    if not all_words:
        return {}, {}, (0.0, 0.0, 0.0), 0

    letterVolume: int = sum(map(len, all_words))
    maxlen: int = max(map(len, all_words))
    while 6 * size**2 < letterVolume or size < math.ceil(maxlen / 4) + 1:
        size += 1

    sizeUpStep: int = max(1, int(math.log(max(letterVolume, 2), 4) - 2))

    edge: int = size - 1
    center: Vec = (edge / 2, edge / 2, edge / 2)

    #what letter is occupying each voxel
    output: dict[Vec, str] = {}
    #maps words to the voxels that they occupy
    groups: dict[str, list[Vec]] = {}

    #hashmap of all surface voxel positions, including the corners
    grid: set[Vec] = set()
    #hashmap of corner voxel positions, which are blacklisted
    corners: set[Vec] = set()
    #the directions of words that occupy voxels, to check for valid crossings on placement
    dirs: dict[Vec, set[Vec]] = {}

    #called before recursion happens
    def Cleanup(*args):
        for v in args:
            del v

    #populate grid; the 6 sides of the cube
    dim: range = range(size)
    for x in dim:
        for y in dim:
            grid.add((x, y, 0))
            grid.add((x, y, edge))
    for x in dim:
        for z in dim:
            grid.add((x, 0, z))
            grid.add((x, edge, z))
    for y in dim:
        for z in dim:
            grid.add((0, y, z))
            grid.add((edge, y, z))

    #populate corners
    corners.add((0, 0, 0))
    corners.add((0, 0, edge))
    corners.add((0, edge, 0))
    corners.add((0, edge, edge))
    corners.add((edge, 0, 0))
    corners.add((edge, 0, edge))
    corners.add((edge, edge, 0))
    corners.add((edge, edge, edge))

    """
    Given a valid position on the grid, returns the transformed position
    by moving in "dir" direction in "units" steps.
    This version should only be used to populate the lookup table; use FastTransform() otherwise.
    """
    def RecursiveTransform(pos: Vec, dir: Vec, units: int) -> tuple[Vec|None, Vec|None]:
        if units == 0: return pos, dir #base case; no more moves
        if pos not in grid: return None, None #base case; input position is invalid

        #recursive case; "units" is negative, normalize and invert the direction
        if units < 0: return RecursiveTransform(pos, VecNeg(dir), -units)

        nxt: Vec = VecAdd(pos, dir)
        if nxt in corners: return None, None #base case; corner positions are invalid

        #recursive case; move in a straight line
        if nxt in grid: return RecursiveTransform(nxt, dir, units - 1)

        #recursive case; turn around a corner
        for adj in Adjacents:
            if adj == dir or adj == VecNeg(dir): continue
            nxt = VecAdd(pos, adj)
            if nxt in grid and VecSub(pos, adj) not in grid:
                return RecursiveTransform(nxt, adj, units - 1)

        #base case; something went wrong
        return None, None

    #represents the output of Transform() in single units
    preStepsMap: dict[tuple[Vec|None, Vec|None], tuple[Vec|None, Vec|None]] = {}
    for p in grid:
        if p in corners: continue
        for d in Adjacents:
            preStepsMap[p, d] = RecursiveTransform(p, d, 1)

    """
    Given a valid position on the grid, returns the transformed position
    by moving in "dir" direction in "units" steps.
    """
    def FastTransform(pos: Vec|None, dir: Vec|None, units: int) -> tuple[Vec|None, Vec|None]:
        if pos is None or dir is None: return None, None
        if units == 0: return pos, dir
        if units < 0:
            dir = VecNeg(dir)
            units *= -1
        while pos and dir and units > 0:
            units -= 1
            pos, dir = preStepsMap[pos, dir]
        return pos, dir

    #represents the output of Impose() at all possible lengths
    prePathsMap: dict[tuple[Vec|None, Vec|None], list[tuple[Vec|None, Vec|None]]] = {}
    for p in grid:
        if p in corners: continue
        for d in Adjacents:
            cur: Vec | None = p
            cd: Vec | None = d
            seen: set[Vec] = set()
            out: list[tuple[Vec|None, Vec|None]] = []
            while len(out) < maxlen and cur is not None and cur not in seen:
                seen.add(cur)
                out.append((cur, cd))
                cur, cd = preStepsMap[cur, cd]
            prePathsMap[p, d] = out

    #a tuple (of arbitrary size) of neighboring voxels for every valid voxel in the grid
    preNeighborsMap: dict[Vec, tuple[Vec, ...]] = {}
    for p in grid:
        if p in corners: continue
        neighbors: list[Vec] = []
        for adj in Adjacents:
            adjPos, _ = FastTransform(p, adj, 1)
            if adjPos: neighbors.append(adjPos)
        preNeighborsMap[p] = tuple(neighbors)

    """
    Wraps the given word around the cube and returns its projection area and the direction of each voxel.
    Returns None if the word couldn't be wrapped, either because it's too long or the position is invalid.
    """
    def Impose(w: str, pos: Vec, dir: Vec) -> tuple[list[Vec]|None, VecSpace|None]:
        if pos in corners or pos not in grid: return None, None

        path: list[tuple[Vec|None, Vec|None]] = prePathsMap[pos, dir][:len(w)]
        if len(path) != len(w): return None, None

        area: list[Vec] = [] #voxels that are occupied by the word
        vspace: VecSpace = {} #the direction that every voxel is facing
        for t in path:
            assert t[0] and t[1] #for typehinting
            area.append(t[0])
            vspace[t[0]] = t[1]

        return area, vspace

    """
    Checks if a word imposed at the given position and direction is valid.
    If it is, returns a tuple of the following:
- Number of intersections with other words
- List of voxels that the word is occupying
- What direction each voxel is facing to connect characters
    Otherwise, returns all None.
    """
    def Check(w: str, pos: Vec, dir: Vec) -> tuple[int|None, list[Vec]|None, VecSpace|None]:
        area, vspace = Impose(w, pos, dir)
        if not (area and vspace): return None, None, None

        crosses: int = 0
        for i, at in enumerate(area):
            char: str = w[i]
            exists: str|None = output.get(at)

            if exists: #voxel is occupied, check for matching character
                if exists != char: return None, None, None
                if cdir := vspace.get(at):
                    #if sharing letters, cannot be parallel to existing words
                    if d := dirs.get(at):
                        if cdir in d: return None, None, None
                        if VecNeg(cdir) in d: return None, None, None
                crosses += 1
            else: #voxel is not occupied; ensure there isn't any adjacent occupied voxels
                for adjPos in preNeighborsMap[at]:
                    if adjPos in vspace: continue
                    if adjPos in output: return None, None, None

        return crosses, area, vspace

    """
    Writes the given word to output and dirs at the given position and direction.
    Will apply sanity checks to ensure validity of the placement.
    Returns a list of newly occupied voxels.
    """
    def Place(w: str, pos: Vec, dir: Vec) -> list[Vec]:
        area, vspace = Impose(w, pos, dir)
        assert area and vspace, f"Invalid Impose area for placement on {w}, {pos}, {dir}"

        group: list[Vec] = []
        new: list[Vec] = []
        for i, at in enumerate(area):
            if at not in output: new.append(at)
            char: str = w[i]
            existing: str|None = output.get(at)
            assert existing is None or existing == char, f"Placement collision on {w}, {pos}, {dir}"
            output[at] = char

            cdir: Vec|None = vspace.get(at)
            assert cdir, "cdir missing in vspace"
            if d := dirs.get(at): d.add(cdir)
            else: dirs[at] = {cdir}

            group.append(at)

        groups[w] = group
        return new

    """
    Calculates the incremental CoM of the current position-sum and count-sum, plus a new imposure area.
    """
    def CandidateCoM(sp: Vec, sc: int, area: list[Vec]) -> Vec:
        np: Vec = sp
        nc: int = sc
        for v in area:
            if v not in output:
                np = VecAdd(np, v)
                nc += 1
        return np[0] / nc, np[1] / nc, np[2] / nc

    """
    Looks for the best spot to place a new word, by attempting to balance center of mass.
    There is a certain degree of bias towards number of intersections, which can influence the choice.
    Returns the position and direction to place it in if found, otherwise returns None.
    Setting "diverge" to true will instead find the least balancing location (bias still applied).
    """
    def BestPlacement(w: str, sp: Vec, sc: int, diverge: bool=False) -> tuple[Vec|None, Vec|None]:
        bestPos: Vec|None = None
        bestDir: Vec|None = None
        bestScore: float = -math.inf if diverge else math.inf
        for pos in grid:
            if pos in corners: continue
            for dir in Adjacents:
                n, area, _ = Check(w, pos, dir)
                if n is None or area is None: continue
                CoMDisp: Vec = VecSub(CandidateCoM(sp, sc, area), center)
                CoMDistSq: float = VecDot(CoMDisp, CoMDisp)
                score: float
                if intersectionBias != 0:
                    dist: float = max(CoMDistSq**.5, 1e-6)
                    bias: float = 1 + n * intersectionBias * .01
                    score = dist * bias if diverge else dist / bias
                else:
                    score = CoMDistSq
                if (score > bestScore) if diverge else (score < bestScore):
                    bestScore = score
                    bestPos = pos
                    bestDir = dir

        return bestPos, bestDir

    #keep track of CoM accumulated to use in all future placements
    sp: Vec = (0, 0, 0)
    sc: int = 0

    #priority words are placed first, in a way that maximizes *imbalance*
    for w in priority:
        if CANCEL_FLAG:
            return {}, {}, (0, 0, 0), 0

        pos, dir = BestPlacement(w, sp, sc, True)
        if pos and dir:
            added: list[Vec] = Place(w, pos, dir)
            for v in added: sp = VecAdd(sp, v)
            sc += len(added)
        else:
            Cleanup(output, groups, grid, corners, dirs)
            return Generate(words, priority, intersectionBias=intersectionBias, size=size + sizeUpStep)

    #for every other word, place the longest words first and try to increase balance
    ordered: list[str] = sorted(words, key=len, reverse=True)
    for w in ordered:
        if CANCEL_FLAG:
            return {}, {}, (0, 0, 0), 0

        if w in priority: continue
        pos, dir = BestPlacement(w, sp, sc)
        if pos and dir:
            added: list[Vec] = Place(w, pos, dir)
            for v in added: sp = VecAdd(sp, v)
            sc += len(added)
        else:
            Cleanup(output, groups, grid, corners, dirs)
            return Generate(words, priority, intersectionBias=intersectionBias, size=size + sizeUpStep)

    finalCoM: Vec = CoM(output)
    print(f"Algorithm: finished at size={size}, CoM={repr(finalCoM)}")
    return output, groups, finalCoM, size

"""
Greedy "heuristic best" fill order: at every step, fill the word that leaves
the filled letters' center of mass closest to the cube's center.
Returns (order, dists), where dists[i] is the CoM distance after filling order[i].
Assumes every group is non-empty.
"""
def SolveOrder(
    groups: dict[str, list[Vec]],
    size: int,
) -> tuple[list[str], list[float]]:
    c: float = (size - 1) / 2

    # which words own each voxel, and per-word coordinate sums / counts of unfilled voxels
    owners: dict[Vec, list[str]] = {}
    remSum: dict[str, list[float]] = {}
    remCnt: dict[str, int] = {}
    for w, vox in groups.items():
        remSum[w] = [sum(v[0] for v in vox), sum(v[1] for v in vox), sum(v[2] for v in vox)]
        remCnt[w] = len(vox)
        for v in vox:
            owners.setdefault(v, []).append(w)

    filled: set[Vec] = set()
    sx = sy = sz = 0.0 # coordinate sums of all filled voxels
    sc = 0 # number of filled voxels
    remaining: set[str] = set(groups)
    order: list[str] = []
    dists: list[float] = []

    while remaining:
        best: tuple[tuple[float, str], str, float] | None = None
        for w in remaining:
            n = sc + remCnt[w]
            s = remSum[w]
            dx = (sx + s[0]) / n - c
            dy = (sy + s[1]) / n - c
            dz = (sz + s[2]) / n - c
            d = math.sqrt(dx*dx + dy*dy + dz*dz)
            key = (round(d, 9), w)           # rounding + word name = stable tie-break
            if best is None or key < best[0]:
                best = (key, w, d)

        assert best
        _, w, d = best
        for v in groups[w]:
            if v in filled: continue          # shared crossing voxel, already counted
            filled.add(v)
            sx += v[0]; sy += v[1]; sz += v[2]; sc += 1
            for u in owners[v]:               # every word through v has one fewer unfilled voxel
                s = remSum[u]
                s[0] -= v[0]; s[1] -= v[1]; s[2] -= v[2]
                remCnt[u] -= 1

        remaining.remove(w)
        order.append(w)
        dists.append(d)

    return order, dists

#everything below is for interoperability with Pyodide

class Input(typing.TypedDict):
    Words: list[str]
    Priority: list[str]
    IntersectionBias: float
    Size: int

class Output(typing.TypedDict):
    Voxels: list[list[typing.Any]]
    Words: dict[str, list[Vec]]
    CoM: list[float]
    Size: int
    OptimalPath: list[str]
    OptimalCoMs: list[float]

#debounce for the interface
RUNNING: bool = False

"""
Main interface function that will be called from a Javascript environment.
Will check for the "RUNNING" flag; will wait for existing generation process to cancel before running.
"""
def GenerateJSON(i: Input) -> Output | None:
    global CANCEL_FLAG, RUNNING
    if RUNNING:
        print("Algorithm: canceling previous generator process...")
        CANCEL_FLAG = True
        while RUNNING:
            pass

    voxels = words = CoM_val = canceled = optPath = optCoMs = None
    try:
        RUNNING = True
        voxels, words, CoM_val, size = Generate(
            set(i["Words"]),
            set(i["Priority"]),
            intersectionBias=i["IntersectionBias"],
            size=i["Size"]
        )
        optPath, optCoMs = SolveOrder(words, size)
    except Exception:
        raise
    finally:
        RUNNING = False
        if CANCEL_FLAG:
            CANCEL_FLAG = False
            canceled = True

    if canceled:
        return None

    return {
        "Voxels": [[p[0], p[1], p[2], c] for p, c in voxels.items()],
        "Words": words,
        "CoM": [CoM_val[0], CoM_val[1], CoM_val[2]],
        "Size": size,
        "OptimalPath": optPath,
        "OptimalCoMs": optCoMs,
    }
