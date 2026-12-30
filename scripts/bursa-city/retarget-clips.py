#!/usr/bin/env python3
"""Retargets GLB humanoid clips (Mesh2Motion / Quaternius names, or Rocketbox "Bip01" names) onto the skeleton of Bursa City
and writes ONE new clip file in the layout of data/models/people/anims.glb plus a JSON like anims.json.

  python3 -I convert.py --game <data/models/people> --src <folder with clips> --list clips.json --out anims_extra
  python3 -I convert.py ... --validate        compares conversions with clips the game already has

Needs Python 3 and numpy. Runs nothing from the sources; EXT_meshopt_compression is decoded here (own code, after the public
specification of the extension).

The game stores, per bone, r = parentRest * local(t) * inverse(rest) in model axes (x left, y up, z forward): the turn of the
bone against its parent, both measured from rest. With D(b) = world(b,t) * inverse(restWorld(b)) that is r = D(parent)^-1 D(b).
Two skeletons at rest do not point the same way (T-pose against A-pose), so D_game = D_source * A(b), where A(b) turns the game's
resting bone onto the source's resting bone.
"""
import argparse, json, os, struct, sys
import numpy as np

FPS = 30
# ------------------------------------------------------------------ quaternions, x y z w, arrays (..., 4)
def mul(a, b):
    a, b = np.broadcast_arrays(np.asarray(a, float), np.asarray(b, float))
    ax, ay, az, aw = np.moveaxis(a, -1, 0); bx, by, bz, bw = np.moveaxis(b, -1, 0)
    return np.stack([aw*bx+ax*bw+ay*bz-az*by, aw*by-ax*bz+ay*bw+az*bx, aw*bz+ax*by-ay*bx+az*bw, aw*bw-ax*bx-ay*by-az*bz], -1)
def inv(q): return np.asarray(q, float) * [-1, -1, -1, 1]
def norm(v): return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)
def rot(q, v):
    q, v = np.asarray(q, float), np.asarray(v, float)
    u = q[..., :3]; t = 2 * np.cross(u, np.broadcast_to(v, np.broadcast_shapes(u.shape, v.shape)))
    return v + q[..., 3:] * t + np.cross(u, t)
def arc(a, b):
    """shortest turn from direction a to direction b"""
    a, b = np.broadcast_arrays(norm(np.asarray(a, float)), norm(np.asarray(b, float)))
    w = 1 + (a * b).sum(-1, keepdims=True)
    return norm(np.concatenate([np.cross(a, b), np.maximum(w, 1e-9)], -1))
def angle(a, b): return np.degrees(2 * np.arccos(np.clip(np.abs((a * b).sum(-1)), 0, 1)))
def from_axes(m):
    """3x3 (columns) to quaternion"""
    t = np.trace(m)
    if t > 0:
        s = 2 * np.sqrt(t + 1); return np.array([(m[2,1]-m[1,2])/s, (m[0,2]-m[2,0])/s, (m[1,0]-m[0,1])/s, s/4])
    i = int(np.argmax(np.diag(m))); j, k = (i+1) % 3, (i+2) % 3
    s = 2 * np.sqrt(1 + m[i,i] - m[j,j] - m[k,k]); q = np.zeros(4)
    q[i] = s/4; q[j] = (m[j,i]+m[i,j])/s; q[k] = (m[k,i]+m[i,k])/s; q[3] = (m[k,j]-m[j,k])/s
    return q
def yaw_q(a): a = np.asarray(a, float); z = np.zeros_like(a); return np.stack([z, np.sin(a/2), z, np.cos(a/2)], -1)
def continuous(q):
    q = q.copy()
    for f in range(1, len(q)): q[f] *= np.where((q[f] * q[f-1]).sum(-1, keepdims=True) < 0, -1, 1)
    return q

# ------------------------------------------------------------------ meshopt vertex codec (v0, v1) and its filters
def meshopt(data, count, stride, filt):
    v = data[0] & 15
    if data[0] >> 4 != 10 or v > 1: raise ValueError('not a meshopt attribute stream')
    tail = stride + (stride // 4 if v else 0)
    last = np.frombuffer(data, np.uint8, stride, len(data) - tail).copy()
    chan = data[len(data) - tail + stride:] if v else None
    size = min(8192 // stride & ~15, 256)
    out = np.zeros((count, stride), np.uint8); p = 1; at = 0
    while at < count:
        n = min(size, count - at); al = (n + 15) & ~15
        ctrl = data[p:p + (stride // 4 if v else 0)]; p += len(ctrl)
        block = np.zeros((al, stride), np.uint8)
        for k in range(stride):
            c = ctrl[k // 4] >> (k % 4 * 2) & 3 if v else 0
            if c == 3: block[:n, k] = np.frombuffer(data, np.uint8, n, p); p += n; continue
            if c == 2: continue
            bits = (0, 2, 4, 8) if not v else ((0, 1, 2, 4), (1, 2, 4, 8))[c]
            head = p; groups = al // 16; p += (groups + 3) // 4
            for g in range(groups):
                b = bits[data[head + g // 4] >> (g % 4 * 2) & 3]
                if b == 0: continue
                if b == 8: block[g*16:g*16+16, k] = np.frombuffer(data, np.uint8, 16, p); p += 16; continue
                raw = data[p:p + 2 * b]; p += 2 * b; top = (1 << b) - 1
                for i in range(16):
                    byte = raw[i * b // 8]
                    e = byte >> (i % 8) & 1 if b == 1 else byte >> (8 - b - i * b % 8) & top
                    if e == top: e = data[p]; p += 1
                    block[g*16+i, k] = e
        for k in range(0, stride, 4):
            ch = chan[k // 4] if v else 0
            w = (1, 2, 4)[ch & 3]; t = ('u1', '<u2', '<u4')[ch & 3]; nb = 8 * w; mask = (1 << nb) - 1
            d = block[:n, k:k+4].copy().view(t).astype(np.int64); l = last[k:k+4].copy().view(t).astype(np.int64)
            if ch & 3 == 2:
                r = (32 - (ch >> 4)) & 31; cur = l
                for i in range(n): cur = (((d[i] << r) | (d[i] >> (32 - r))) & mask) ^ cur if r else d[i] ^ cur; d[i] = cur
            else: d = (np.cumsum(-(d & 1) ^ (d >> 1), 0) + l) & mask
            out[at:at+n, k:k+4] = d.astype(t).view(np.uint8).reshape(n, 4)
        last = out[at+n-1].copy(); at += n
    if len(data) - p < tail: raise ValueError('meshopt stream overrun')
    if filt == 'QUATERNION':
        s = out.view('<i2').astype(float); one = (s[:, 3].astype(int) | 3).astype(float); q = s[:, :3] / one[:, None] / np.sqrt(2)
        w = np.sqrt(np.maximum(0, 1 - (q * q).sum(1))); m = s[:, 3].astype(int) & 3; r = np.zeros((count, 4))
        i = np.arange(count)
        for c in range(3): r[i, (m + 1 + c) & 3] = q[:, c]
        r[i, m] = w; return np.round(r * 32767).astype('<i2').tobytes()
    if filt == 'EXPONENTIAL':
        s = out.view('<i4'); return np.ldexp(((s << 8) >> 8).astype(float), s >> 24).astype('<f4').tobytes()
    if filt not in (None, 'NONE'): raise ValueError('filter ' + filt)
    return out.tobytes()

# ------------------------------------------------------------------ GLB
class Glb:
    T = {5120: 'i1', 5121: 'u1', 5122: '<i2', 5123: '<u2', 5125: '<u4', 5126: '<f4'}
    W = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}
    def __init__(s, path):
        b = open(path, 'rb').read(); n = struct.unpack_from('<I', b, 12)[0]
        s.j = json.loads(b[20:20+n]); s.bin = b[28+n:]; s.cache = {}
        s.nodes = s.j['nodes']; s.up = {c: i for i, d in enumerate(s.nodes) for c in d.get('children', [])}
        s.at = {d['name']: i for i, d in enumerate(s.nodes) if 'name' in d}
    def view(s, i):
        if i not in s.cache:
            v = s.j['bufferViews'][i]; e = v.get('extensions', {}).get('EXT_meshopt_compression') or v.get('extensions', {}).get('KHR_meshopt_compression')
            if e:
                if e['mode'] != 'ATTRIBUTES': raise ValueError('mode ' + e['mode'])
                o = e.get('byteOffset', 0); s.cache[i] = meshopt(s.bin[o:o+e['byteLength']], e['count'], e['byteStride'], e.get('filter'))
            else: o = v.get('byteOffset', 0); s.cache[i] = s.bin[o:o+v['byteLength']]
        return s.cache[i]
    def read(s, i):
        a = s.j['accessors'][i]; v = s.j['bufferViews'][a['bufferView']]; t = np.dtype(s.T[a['componentType']]); w = s.W[a['type']]
        e = v.get('extensions', {}).get('EXT_meshopt_compression', {}); step = e.get('byteStride') or v.get('byteStride') or t.itemsize * w
        raw = np.frombuffer(s.view(a['bufferView']), np.uint8)[a.get('byteOffset', 0):]
        idx = np.arange(a['count'])[:, None] * step + np.arange(t.itemsize * w)
        d = raw[idx].copy().view(t).astype(float)
        if a.get('normalized'): d = np.maximum(d / np.iinfo(t).max, -1)
        return d
    def world(s, local=None):
        """rotations and positions of all nodes in model space; local = {(node, path): array over frames}"""
        local = local or {}; R, P = {}, {}
        def go(i):
            if i in R: return
            d = s.nodes[i]; q = local.get((i, 'rotation'), np.array(d.get('rotation', [0, 0, 0, 1.]))); p = local.get((i, 'translation'), np.array(d.get('translation', [0, 0, 0.])))
            if i in s.up:
                u = s.up[i]; go(u); R[i] = mul(R[u], q); P[i] = P[u] + rot(R[u], p)
            else: R[i], P[i] = norm(q), p
        for i in range(len(s.nodes)): go(i)
        return R, P
    def sample(s, anim, rate=1.):
        """a clip at 30 pictures a second"""
        tr = []
        for c in anim['channels']:
            if c['target']['path'] == 'scale': continue
            m = anim['samplers'][c['sampler']]; tr.append((c['target']['node'], c['target']['path'], m.get('interpolation', 'LINEAR'), s.read(m['input'])[:, 0] / rate, s.read(m['output'])))
        end = max(t[3][-1] for t in tr); n = int(round(end * FPS)) + 1; time = np.linspace(0, end, n); out = {}
        for i, path, kind, t, v in tr:
            if len(t) == 1: out[i, path] = np.repeat(v, n, 0); continue
            k = np.clip(np.searchsorted(t, time, 'right') - 1, 0, len(t) - 2); m = np.clip((time - t[k]) / (t[k+1] - t[k]), 0, 1)[:, None]
            if kind == 'STEP': m = np.floor(m)
            elif kind != 'LINEAR': raise ValueError(kind)
            a, b = v[k], v[k+1]
            if path == 'rotation': b = b * np.where((a * b).sum(1, keepdims=True) < 0, -1, 1)
            x = a * (1 - m) + b * m; out[i, path] = norm(x) if path == 'rotation' else x
        return out, n

BIP = {'pelvis': 'Pelvis', 'spine_01': 'Spine', 'spine_02': 'Spine1', 'spine_03': 'Spine2', 'neck_01': 'Neck', 'head': 'Head'}
for a, b in (('l', 'L'), ('r', 'R')):
    BIP.update({f'clavicle_{a}': f'{b} Clavicle', f'upperarm_{a}': f'{b} UpperArm', f'lowerarm_{a}': f'{b} Forearm', f'hand_{a}': f'{b} Hand',
                f'thigh_{a}': f'{b} Thigh', f'calf_{a}': f'{b} Calf', f'foot_{a}': f'{b} Foot', f'ball_{a}': f'{b} Toe0'})
    for k, f in enumerate(('thumb', 'index', 'middle', 'ring', 'pinky')):
        for x, y in (('01', ''), ('02', '1'), ('03', '2')): BIP[f'{f}_{x}_{a}'] = f'{b} Finger{k}{y}'

class Skeleton:
    """bones by the names of the game, parents first, with their rest in model space"""
    def __init__(s, glb, names=None):
        s.glb = glb; bip = 'Bip01 Pelvis' in glb.at
        find = (lambda n: glb.at.get('Bip01 ' + BIP[n]) if n in BIP else None) if bip else (lambda n: glb.at.get(n))
        R, P = glb.world(); order = []
        want = set(names or [glb.nodes[i]['name'] for i in glb.j['skins'][0]['joints'] if glb.nodes[i]['name'].lower() != 'root'])
        s.node = {n: find(n) for n in want}; miss = [n for n in want if s.node[n] is None]
        if miss: raise ValueError(f'bones missing: {miss}')
        back = {i: n for n, i in s.node.items()}; s.parent = {}
        for n, i in s.node.items():
            u = glb.up.get(i)
            while u is not None and u not in back: u = glb.up.get(u)
            s.parent[n] = back.get(u)
        def add(n):
            if n in order: return
            if s.parent[n]: add(s.parent[n])
            order.append(n)
        for n in sorted(want): add(n)
        s.bones = order; s.q = {n: R[i] for n, i in s.node.items()}; s.p = {n: P[i] for n, i in s.node.items()}
    def leg(s): return np.linalg.norm(s.p['calf_l'] - s.p['thigh_l']) + np.linalg.norm(s.p['foot_l'] - s.p['calf_l'])

def alignment(g, s):
    """A(b): from the resting bone of the game to the resting bone of the source"""
    A = {}
    nxt = {'upperarm': 'lowerarm', 'lowerarm': 'hand', 'thigh': 'calf', 'calf': 'foot'}
    for b in g.bones:
        base, _, side = b.rpartition('_'); up = A.get(g.parent[b], np.array([0, 0, 0, 1.])); to = None
        if base in nxt: to = f'{nxt[base]}_{side}'
        elif base[-3:] in ('_01', '_02') and side in 'lr': to = f'{base[:-1]}{int(base[-1]) + 1}_{side}'
        if base == 'hand':
            f = lambda k: (lambda z, y: np.stack([np.cross(norm(y - (y @ z) * z), z), norm(y - (y @ z) * z), z], 1))(norm(k.p[f'middle_01_{side}'] - k.p[b]), k.p[f'index_01_{side}'] - k.p[f'pinky_01_{side}'])
            A[b] = from_axes(f(s) @ f(g).T)
        elif base == 'foot':
            d = [k.p[f'ball_{side}'] - k.p[b] for k in (g, s)]; A[b] = yaw_q(np.arctan2(d[1][0], d[1][2]) - np.arctan2(d[0][0], d[0][2]))
        elif base == 'ball': A[b] = up
        elif to: A[b] = mul(arc(rot(up, g.p[to] - g.p[b]), s.p[to] - s.p[b]), up)
        elif base[-3:] == '_03' and side in 'lr': A[b] = up
        else: A[b] = np.array([0, 0, 0, 1.])
    return A

def fk(g, D, pel):
    P = {}
    for b in g.bones:
        u = g.parent[b]; P[b] = pel if u is None else P[u] + rot(D[u], g.p[b] - g.p[u])
    return P

def retarget(g, body, s, local, n, opt):
    """turns D per game bone and the way of the hips (in hip heights); the legs are solved on `body`, one real person of the game"""
    R, P = s.glb.world(local); A = opt['A']; full = lambda x, w: np.broadcast_to(x, (n, w))
    D = {b: norm(mul(mul(full(R[s.node[b]], 4), inv(s.q[b])), A[b])) for b in g.bones}
    pos = {b: full(P[s.node[b]], 3) - s.p[b] for b in ('pelvis', 'foot_l', 'foot_r')}
    turned = None
    if opt.get('turn') or opt.get('still'):       # the turn of the body, or its way over the ground, goes to the code
        f = rot(D['pelvis'], [0, 0, 1.]); yaw = np.unwrap(np.arctan2(f[:, 0], f[:, 2])); yaw = yaw - yaw[0]
        if opt.get('turn'):
            # one smooth curve from start to end: what sways round it stays in the hips
            goal = np.radians(opt['turn']); k = np.clip(yaw / goal, 0, 1); k = np.maximum.accumulate(k); k = k / max(k[-1], 1e-6)
            turned = k * goal; back = yaw_q(-turned)
            D = {b: mul(back, q) for b, q in D.items()}
            pos = {b: rot(back, v + s.p[b]) - s.p[b] for b, v in pos.items()}
    off = pos['pelvis'].mean(0) if opt.get('loop') else pos['pelvis'][0]      # like the clips of the game: standing over the origin
    pos = {b: v - off * [1, 0, 1] for b, v in pos.items()}
    k = body.leg() / s.leg()
    if opt.get('strip'):                              # steady way over the ground out of the clip (gaits with travel)
        way = np.linspace(0, 1, n)[:, None] * (pos['pelvis'][-1] - pos['pelvis'][0]) * [1, 0, 1]; pos = {b: v - way for b, v in pos.items()}
    pel = body.p['pelvis'] + pos['pelvis'] * k
    Q = fk(body, D, pel); worst = 0
    for t in '_l', '_r':                              # ankles where the source has them
        S = Q['thigh' + t]; T = body.p['foot' + t] + pos['foot' + t] * k; T = T - (body.p['foot' + t] - body.p['thigh' + t] - (s.p['foot' + t] - s.p['thigh' + t]) * k) * [1, 0, 1]
        l1 = np.linalg.norm(body.p['calf' + t] - body.p['thigh' + t]); l2 = np.linalg.norm(body.p['foot' + t] - body.p['calf' + t])
        d = np.linalg.norm(T - S, axis=1, keepdims=True); lim = (l1 + l2) * 0.998; worst = max(worst, float((d - lim).max())); a = (T - S) / d; d = np.minimum(d, lim)
        knee = Q['calf' + t] - S; pole = knee - (knee * a).sum(1, keepdims=True) * a
        # a straight leg has no plane of its own: then the knee goes where the thigh looks
        fwd = rot(D['thigh' + t], rot(inv(A['thigh' + t]), [0, 0, 1.])); fwd = fwd - (fwd * a).sum(1, keepdims=True) * a
        pole = norm(norm(fwd) * 0.03 + pole)
        c = np.clip((l1*l1 + d*d - l2*l2) / (2*l1*d), -1, 1); E = S + a * l1 * c + pole * l1 * np.sqrt(1 - c*c); T = S + a * d
        for b, x, y in (('thigh', E, S), ('calf', T, E)):
            nx = {'thigh': 'calf', 'calf': 'foot'}[b] + t; b += t; D[b] = mul(arc(rot(D[b], body.p[nx] - body.p[b]), x - y), D[b])
    hip = (pel - body.p['pelvis']) / body.p['pelvis'][1]
    return D, hip, turned, worst

def local_turns(g, D): return {b: continuous(norm(D[b] if g.parent[b] is None else mul(inv(D[g.parent[b]]), D[b]))) for b in g.bones}

def close_loop(r, hip):
    """returns the clip with its last picture equal to its first, and what was done"""
    seam = max(angle(q[-1], q[0]).max() for q in r.values()); h = np.abs(hip[-1] - hip[0]).max(); step = max(np.percentile(angle(q[1:], q[:-1]), 95) for q in r.values())
    if seam < 0.5 and h < 0.002: how, m = 'closed', 0
    elif seam < 2.2 * step + 1: how, m = 'closing picture added', 0; r = {b: np.concatenate([q, q[:1]]) for b, q in r.items()}; hip = np.concatenate([hip, hip[:1]])
    else: how = 'last pictures blended'; m = min(8, len(hip) // 4)
    if m:
        w = (np.arange(1, m + 1) / m); w = (w * w * (3 - 2 * w))[:, None]
        for b, q in r.items():
            q = q.copy(); e = q[0] * (1 if q[0] @ q[-1] > 0 else -1); q[-m:] = norm(q[-m:] * (1 - w) + e * w); r[b] = q
        hip = hip.copy(); hip[-m:] = hip[-m:] * (1 - w) + hip[0] * w
    r = {b: continuous(np.concatenate([q[:-1], q[:1]])) for b, q in r.items()}; hip = np.concatenate([hip[:-1], hip[:1]])
    return r, hip, how, float(seam)

def reduce(v, tol, quat):
    """indices of the keys that straight lines between them need"""
    keep = {0, len(v) - 1}; todo = [(0, len(v) - 1)]
    while todo:
        a, b = todo.pop()
        if b - a < 2: continue
        m = np.arange(a + 1, b); w = ((m - a) / (b - a))[:, None]; x = v[a] * (1 - w) + v[b] * w
        e = angle(norm(x), v[m]) if quat else np.linalg.norm(x - v[m], axis=1); i = int(np.argmax(e))
        if e[i] > tol: keep.add(a + 1 + i); todo += [(a, a + 1 + i), (a + 1 + i, b)]
    return sorted(keep)

def game_pose(g, body, r, hip):
    """what rig.js solve() makes of a clip on a body"""
    D = {}
    for b in g.bones: D[b] = r[b] if g.parent[b] is None else mul(D[g.parent[b]], r[b])
    return D, fk(body, D, body.p['pelvis'] + hip * body.p['pelvis'][1])

def speed(P):
    """ground speed (ahead, to the left): the way of each foot under the body while it stands, the middle half of that time"""
    out = []
    for t in '_l', '_r':
        p = P['ball' + t][:-1]; n = len(p); on = p[:, 1] < p[:, 1].min() + 0.015; best = (0, 0)
        for i in range(n):                            # longest time on the ground, across the seam too
            m = 0
            while m < n and on[(i + m) % n]: m += 1
            best = max(best, (m, i))
        m, i = best; c = max(1, m // 4); a, b = (i + c) % n, (i + max(m - 1 - c, c + 1)) % n; k = (b - a) % n or 1
        out.append((p[a] - p[b]) * FPS / k)
    v = np.mean(out, 0); return round(float(v[2]), 3), round(float(v[0]), 3)

class Writer:
    def __init__(s, base): s.base = base; s.bin = bytearray(); s.acc = []; s.anims = []; s.seen = {}
    def put(s, a, kind):
        a = np.asarray(a, '<f4'); key = (kind, a.tobytes())
        if key in s.seen: return s.seen[key]
        o = len(s.bin); s.bin += a.tobytes()        # one shared view: the JSON stays small
        d = {'bufferView': 0, 'byteOffset': o, 'componentType': 5126, 'count': len(a), 'type': kind}
        if kind == 'SCALAR': d['min'], d['max'] = [round(float(a.min()), 5)], [round(float(a.max()), 5)]
        s.acc.append(d); s.seen[key] = len(s.acc) - 1; return s.seen[key]
    def clip(s, name, g, r, hip, pelvis_only=False):
        ch, sm = [], []; time = np.arange(len(hip)) / FPS; glb = g.glb
        def track(node, path, v, tol):
            k = reduce(v, tol, path == 'rotation'); still = len(k) == 2 and (angle(v[0], v[-1]) if path == 'rotation' else np.linalg.norm(v[0] - v[-1])) < tol; k = k[:1] if still and path == 'rotation' else k; sm.append({'input': s.put(time[k], 'SCALAR'), 'output': s.put(v[k], 'VEC4' if path == 'rotation' else 'VEC3')})
            ch.append({'sampler': len(sm) - 1, 'target': {'node': node, 'path': path}})
        R, P = glb.world()
        for b in g.bones:
            i = g.node[b]; u = R[glb.up[i]]
            track(i, 'rotation', continuous(norm(mul(mul(inv(u), r[b]), R[i]))), 0.8 if b.split('_')[0] in ('thumb', 'index', 'middle', 'ring', 'pinky') else 0.25)
            if g.parent[b] is None: track(i, 'translation', rot(inv(u), hip * g.p[b][1] + g.p[b] - P[glb.up[i]]), 0.0008)
        s.anims.append({'name': name, 'channels': ch, 'samplers': sm})
    def save(s, path, credit):
        nodes = [{k: v for k, v in d.items() if k not in ('mesh', 'skin', 'extras')} for d in s.base.nodes]
        j = {'asset': {'version': '2.0', 'generator': 'bursa-city convert.py', 'copyright': credit}, 'scene': 0, 'scenes': [{'nodes': [i for i in range(len(nodes)) if i not in s.base.up]}],
             'nodes': nodes, 'skins': [{'joints': s.base.j['skins'][0]['joints']}], 'animations': s.anims, 'accessors': s.acc, 'bufferViews': [{'buffer': 0, 'byteLength': len(s.bin)}], 'buffers': [{'byteLength': len(s.bin)}]}
        t = json.dumps(j, separators=(',', ':')).encode(); t += b' ' * (-len(t) % 4); b = bytes(s.bin) + b'\0' * (-len(s.bin) % 4)
        with open(path, 'wb') as f: f.write(struct.pack('<4sIIII', b'glTF', 2, 28 + len(t) + len(b), len(t), 0x4E4F534A) + t + struct.pack('<II', len(b), 0x004E4942) + b)

def load_game_clip(g, glb, a):
    """a clip of a file in the game's layout, as bakeClips() reads it"""
    local, n = glb.sample(a); R, P = glb.world(); r = {}
    for b in g.bones:
        i = glb.at[b]; q = local.get((i, 'rotation'), np.repeat(np.array(glb.nodes[i].get('rotation', [0, 0, 0, 1.]))[None], n, 0)); u = R[glb.up[i]]; r[b] = continuous(norm(mul(mul(u, q), inv(R[i]))))
    i = glb.at['pelvis']; t = local.get((i, 'translation')); u = glb.up[i]
    return r, (rot(R[u], t) + P[u] - P[i]) / P[i][1] if t is not None else np.zeros((n, 3))

def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--game', required=True); ap.add_argument('--src', required=True); ap.add_argument('--list', required=True)
    ap.add_argument('--out', default='anims_extra'); ap.add_argument('--body', default='kerem'); ap.add_argument('--validate', action='store_true'); ap.add_argument('--old-pelvis', action='store_true', help='tilt the pelvis by the constant 34.6 degrees that the present clips have'); o = ap.parse_args()
    base = Glb(os.path.join(o.game, 'anims.glb')); g = Skeleton(base); body = Skeleton(Glb(os.path.join(o.game, o.body + '.glb')), g.bones)
    jobs = json.load(open(o.list)); out = Writer(base); about = {}; rigs = {}; report = []
    old = {a['name']: a for a in base.j['animations']}
    for job in jobs['validate' if o.validate else 'clips']:
        name, file = job['name'], job['file']
        if file not in rigs:
            glb = Glb(os.path.join(o.src, file)); s = Skeleton(glb, g.bones); rigs[file] = (glb, s, alignment(g, s))
        glb, s, A = rigs[file]; a = next((x for x in glb.j['animations'] if x['name'] == job.get('clip')), None) if 'clip' in job else glb.j['animations'][0]
        if a is None: raise SystemExit(f"{file} has no clip {job['clip']}")
        local, n = glb.sample(a, job.get('rate', 1)); D, hip, yaw, short = retarget(g, body, s, local, n, {**job, 'A': A}); r = local_turns(g, D)
        if 'cut' in job:
            f0, f1 = (int(round(x * FPS)) for x in job['cut']); r = {b: q[f0:f1+1] for b, q in r.items()}; hip = hip[f0:f1+1]; yaw = None if yaw is None else yaw[f0:f1+1] - yaw[f0]
        if o.validate:
            r0, h0 = load_game_clip(g, base, old[name]); m = len(h0); x = np.linspace(0, len(hip) - 1, m).round().astype(int); D0, P0 = game_pose(g, body, r0, h0); D1, P1 = game_pose(g, body, {b: q[x] for b, q in r.items()}, hip[x])
            say = lambda L: ' '.join(f"{b}:{np.linalg.norm(P0[b] - P1[b], axis=1).mean() * 100:.1f}" for b in L)
            print(f"{name:14s} frames {len(hip)}/{m}  mean joint gap cm  {say(['pelvis', 'head', 'lowerarm_l', 'hand_l', 'hand_r', 'calf_l', 'foot_l', 'foot_r', 'ball_l'])}  | mean turn gap deg " + ' '.join(f"{b}:{angle(D0[b], D1[b]).mean():.0f}" for b in ('pelvis', 'spine_03', 'head', 'upperarm_l', 'lowerarm_l', 'hand_l', 'index_01_l', 'thigh_l', 'calf_l', 'foot_l'))); continue
        how, seam = '-', 0
        if job.get('loop'): r, hip, how, seam = close_loop(r, hip)
        d = about[name] = {'duration': round((len(hip) - 1) / FPS, 3), 'loop': bool(job.get('loop'))}
        if o.old_pelvis:
            t = np.array([np.sin(np.radians(17.3)), 0, 0, np.cos(np.radians(17.3))]); kids = [b for b in g.bones if g.parent[b] == 'pelvis']
            r['pelvis'] = mul(r['pelvis'], t)
            for b in kids: r[b] = mul(inv(t), r[b])
        D, P = game_pose(g, body, r, hip)
        out.clip(name, g, r, hip)
        if job.get('gait'): d['speed'], side = speed(P); d.update({'side': side} if abs(side) > 0.2 else {})
        if yaw is not None: d['yaw'] = [round(float(np.interp(t, np.arange(len(yaw)), yaw)), 3) for t in np.linspace(0, len(yaw) - 1, 13)]
        report.append((name, how, seam, short))
    if o.validate: return
    out.save(o.out + '.glb', jobs['copyright']); json.dump(about, open(o.out + '.json', 'w'), indent=1); print(json.dumps({n: [h, round(s, 1), round(x, 3)] for n, h, s, x in report}))
    print(len(about), 'clips', os.path.getsize(o.out + '.glb'), 'bytes')
if __name__ == '__main__': main()
