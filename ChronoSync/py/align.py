"""Where a photo falls on another one of the same place, taken at another time.

js/alignment.js runs this in the browser (Pyodide), and it also works in any Python with numpy, pillow, and scikit-image.
`align` takes and returns JSON. Its photos are small copies, of 900 px at most: the page warps the photos themselves.

A point is a complex number, x + y·i, in pixels of the copies. A warp that moves, rotates, and resizes a photo without
deforming it is then `turn * point + shift`: the size of `turn` is the scale, and its angle, the rotation.
"""
import base64
import gc
import io
import json
from functools import lru_cache

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates
from scipy.spatial import cKDTree
from skimage.feature import ORB, SIFT

# How much a photo of the same place can differ from the reference.
MAX_ROTATION = np.radians(30)
MAX_SCALE = 1.4

# Photos taken years apart have few points in common: some ten or twenty, among a hundred wrong matches.
MIN_AGREEING = 7    # matches. Up to five wrong ones agree by chance
TOLERANCE = 9       # px. Near and far things do not move alike when the camera is not in the same spot
MIN_GAIN = 0.003    # of likeness to the reference, over leaving the photo as it is
MIN_SUPPORT = 12    # places of the photo that agree, in the second search
EASY_SUPPORT = 30   # places that agree in an easy pair, which needs no second search

MAX_VOTING = 300    # matches. In an easy pair there are thousands, and the best ones are enough
MAX_SHOWN = 600     # points that the page draws


def read_image(data_url):
    """Gray levels of a photo, from 0 to 1."""
    photo = Image.open(io.BytesIO(base64.b64decode(data_url.split(',', 1)[-1])))
    return np.asarray(photo.convert('L'), dtype=np.float32) / 255    # float32 takes half the memory of float in SIFT


@lru_cache(maxsize=6)    # the same reference comes with every photo
def find_points(data_url, kind):
    """Points that can be found again in another photo: where they are, how they lie, and what they look like.

    How a point lies is another complex number, with its size and its orientation. When a photo is warped, those of its
    points are multiplied by `turn`.
    """
    detector = ORB(n_keypoints=3000) if kind == 'orb' else SIFT()
    try:
        detector.detect_and_extract(read_image(data_url))
    except RuntimeError:    # nothing to hold on to, as in a photo of fog
        return np.zeros(0, dtype=complex), np.zeros(0, dtype=complex), np.zeros((0, 256 if kind == 'orb' else 128))
    size, sense = (detector.scales, 1) if kind == 'orb' else (detector.sigmas, -1)   # SIFT counts its angles backward
    return detector.keypoints @ (1j, 1), size * np.exp(sense * 1j * detector.orientations), detector.descriptors


def is_plausible(turn, margin=1.0):
    scale, limit = abs(turn), MAX_SCALE ** margin
    return (abs(np.angle(turn)) < margin * MAX_ROTATION) & (scale < limit) & (scale > 1 / limit)


def nearest_both_ways(looks, ref_looks):
    """Pairs (i, j) of descriptors that are the nearest of each other, and how different they are.

    It is the squared distance, which for the bits of ORB is the count of those that differ. It goes by parts, because
    the whole table of distances takes hundreds of MB.
    """
    a, b = looks.astype(np.float32), ref_looks.astype(np.float32)
    b_size = (b * b).sum(1)
    nearest = np.zeros(len(a), dtype=int)
    difference = np.zeros(len(a), dtype=np.float32)
    back, back_difference = np.zeros(len(b), dtype=int), np.full(len(b), np.inf, dtype=np.float32)
    for start in range(0, len(a), 500):
        part = a[start:start + 500]
        distances = (part * part).sum(1)[:, None] + b_size - 2 * (part @ b.T)
        nearest[start:start + 500], difference[start:start + 500] = distances.argmin(1), distances.min(1)
        closer = distances.min(0) < back_difference
        back[closer], back_difference[closer] = start + distances.argmin(0)[closer], distances.min(0)[closer]
    i = np.flatnonzero(back[nearest] == np.arange(len(a)))
    return i, nearest[i], difference[i]


def match_points(photo, reference):
    """Points of the photo, and those that look the same in the reference, the most alike first.

    The two points of a match must also lie in a similar way. That takes out most of the wrong matches, and hardly any of
    the right ones.
    """
    (points, lie, looks), (ref_points, ref_lie, ref_looks) = photo, reference
    if not len(points) or not len(ref_points):
        return points[:0], ref_points[:0]
    i, j, difference = nearest_both_ways(looks, ref_looks)
    similar = is_plausible(ref_lie[j] / lie[i], margin=1.2)
    order = np.argsort(difference[similar], kind='stable')
    return points[i[similar][order]], ref_points[j[similar][order]]


def fit(points, targets):
    """The warp that takes some points nearest to their targets (least squares)."""
    x, y = points - points.mean(), targets - targets.mean()
    turn = (y * x.conj()).sum() / (abs(x) ** 2).sum()
    return turn, targets.mean() - turn * points.mean()


def likeness(turn, shift, photo, reference):
    """Correlation of the warped photo with the reference where they overlap. Both come without their finest detail."""
    y, x = np.mgrid[:reference.shape[0]:2, :reference.shape[1]:2]
    source = (x + 1j * y - shift) / turn
    warped = map_coordinates(photo, (source.imag, source.real), order=1, cval=np.nan)
    seen = ~np.isnan(warped)
    if seen.mean() < 0.1:
        return -1.0
    a, b = warped[seen] - warped[seen].mean(), reference[::2, ::2][seen] - reference[::2, ::2][seen].mean()
    return float(a @ b) / max(float(np.sqrt((a @ a) * (b @ b))), 1e-9)


def proposed_warps(points, targets, shape):
    """Up to 25 different warps that take many points to their targets, the most voted first.

    Every two matches propose a warp, and all of them vote for it. There is no chance involved: the same photos always
    give the same warps.
    """
    i, j = np.triu_indices(min(len(points), MAX_VOTING), 1)
    apart = abs(points[i] - points[j]) > 40    # px. Two points that are closer say little about the rotation
    i, j = i[apart], j[apart]
    turn = (targets[i] - targets[j]) / (points[i] - points[j])
    i, turn = i[is_plausible(turn)], turn[is_plausible(turn)]
    shift = targets[i] - turn * points[i]
    voters, their_targets = points[:MAX_VOTING], targets[:MAX_VOTING]
    votes = np.zeros(len(turn), dtype=int)
    for part in np.array_split(np.arange(len(turn)), len(turn) // 1000 + 1):    # by parts, for the memory
        misses = abs(turn[part, None] * voters + shift[part, None] - their_targets)
        votes[part] = (misses < TOLERANCE).sum(1)

    height, width = shape
    corners = np.array([0, width, 1j * height, width + 1j * height])
    places = turn[:, None] * corners + shift[:, None]
    found = []
    while len(found) < 25 and votes.max(initial=0) >= MIN_AGREEING:
        most_voted = votes.argmax()
        warp = turn[most_voted], shift[most_voted]
        for _ in range(3):
            agree = abs(warp[0] * points + warp[1] - targets) < TOLERANCE
            warp = fit(points[agree], targets[agree])
        found.append((*warp, abs(warp[0] * points + warp[1] - targets)))
        for near in (places[most_voted], warp[0] * corners + warp[1]):    # the next one has to be another one
            votes[abs(places - near).max(1) < TOLERANCE] = 0
    return found


def support(points, misses):
    """How many different places of the photo agree on a warp, and how closely. Many points in one spot, as those of a
    lamp, count as one: on their own they do not say how the photo is rotated."""
    agree = misses < TOLERANCE
    crowd = (abs(points[agree, None] - points[agree]) < 45).sum(1)
    return ((1 - (misses[agree] / TOLERANCE) ** 2) / crowd).sum()


def match_near(turn, shift, photo, reference, radius):
    """Points of the photo, and the one that looks most like each among those of the reference near where the warp takes it.

    With so few points to choose from, many are matched that had a better, wrong match somewhere else in the photo.
    """
    (points, lie, looks), (ref_points, ref_lie, ref_looks) = photo, reference
    warped, ref_places = as_columns(turn * points + shift), as_columns(ref_points)
    near = cKDTree(warped).sparse_distance_matrix(cKDTree(ref_places), radius, output_type='ndarray')
    i, j = near['i'], near['j']
    change = ref_lie[j] / (turn * lie[i])
    similar = (abs(np.angle(change)) < np.radians(20)) & (abs(np.log(abs(change))) < np.log(1.3))
    i, j = i[similar], j[similar]
    difference = np.zeros(len(i), dtype=np.float32)
    for part in np.array_split(np.arange(len(i)), len(i) // 20000 + 1):
        difference[part] = ((looks[i[part]].astype(np.float32) - ref_looks[j[part]]) ** 2).sum(1)

    order = np.lexsort((difference, i))
    i, j, difference = i[order], j[order], difference[order]
    _, first, which = np.unique(i, return_index=True, return_inverse=True)
    # A match counts if the next most alike is clearly less so. SIFT can find the same spot twice: that is not another.
    another = abs(ref_points[j] - ref_points[j[first][which]]) > 6
    second = np.full(len(first), np.inf)
    np.minimum.at(second, which[another], difference[another])
    clear = np.isfinite(second) & (difference[first] < 0.9 * second)
    first, how_clear = first[clear], difference[first][clear] / second[clear]
    first = first[np.argsort(how_clear, kind='stable')]
    _, once = np.unique(j[first], return_index=True)    # one match for each point of the reference, the clearest
    return points[i[first[once]]], ref_points[j[first[once]]]


def refine(turn, shift, photo, reference):
    """The warp, corrected with a second search of matches around it: (turn, shift, points, targets, misses), or None."""
    for radius in (30, 20):
        matches, targets = match_near(turn, shift, photo, reference, radius)
        for _ in range(4):
            agree = abs(turn * matches + shift - targets) < max(TOLERANCE, 0.6 * radius)
            if agree.sum() < MIN_AGREEING:
                return None
            turn, shift = fit(matches[agree], targets[agree])
    if not is_plausible(turn):
        return None
    matches, targets = match_near(turn, shift, photo, reference, 30)
    return turn, shift, matches, targets, abs(turn * matches + shift - targets)


def find_warp(photo_url, reference_url):
    """The warp of a photo and what supports it, or None if nothing is better than leaving the photo as it is."""
    smooth_photo, smooth_reference = [gaussian_filter(read_image(url), 2) for url in (photo_url, reference_url)]
    untouched = likeness(1, 0, smooth_photo, smooth_reference)
    proposed, fallback = [], None
    for kind in ('orb', 'sift'):    # SIFT is slower, but it finds more when most of the scene has changed
        photo, reference = find_points(photo_url, kind), find_points(reference_url, kind)
        matches, targets = match_points(photo, reference)
        warps = [(turn, shift, matches, targets, misses)
                 for turn, shift, misses in proposed_warps(matches, targets, smooth_photo.shape)]
        proposed += warps
        if kind == 'sift':
            warps = [warp for warp in (refine(*warp[:2], photo, reference) for warp in proposed) if warp]

        # The best supported warp that makes the photo more like the reference. The likeness does not choose: things that
        # change between the photos, as leaves or shadows, would mislead it.
        for turn, shift, matches, targets, misses in sorted(warps, key=lambda warp: -support(warp[2], warp[4])):
            places, agree = support(matches, misses), misses < TOLERANCE
            if kind == 'sift' and places < MIN_SUPPORT:
                break
            likely = likeness(turn, shift, smooth_photo, smooth_reference)
            if agree.sum() < MIN_AGREEING or likely < untouched + MIN_GAIN:
                continue
            found = {
                'turn': turn, 'shift': shift, 'agreeing': targets[agree], 'all': turn * photo[0] + shift,
                'debug': {'points': kind, 'matches': len(matches), 'agreeing': int(agree.sum()),
                          'support': round(float(places), 1), 'scale': abs(turn), 'rotation': np.degrees(np.angle(turn)),
                          'likeness': likely, 'untouched': untouched},
            }
            if kind == 'sift' or places >= EASY_SUPPORT:
                return found
            fallback = found    # good if SIFT finds nothing, as in photos with few details
            break
    return fallback


def as_columns(points):
    return np.column_stack([points.real, points.imag])


def as_pairs(points):
    """Points as [x, y], at most MAX_SHOWN of them, taken evenly."""
    some = points[::max(1, -(-len(points) // MAX_SHOWN))]
    return as_columns(some).round(2).tolist()


def align(payload_json):
    """{ref_b64, img_b64} → {matrix, kp_ref, kp_all, error}. Without img_b64, the points of the reference itself."""
    payload = json.loads(payload_json)
    answer = {'matrix': [[1, 0, 0], [0, 1, 0]], 'kp_ref': [], 'kp_all': []}
    if 'img_b64' not in payload:
        answer['kp_ref'] = as_pairs(find_points(payload['ref_b64'], 'orb')[0])
    else:
        found = find_warp(payload['img_b64'], payload['ref_b64'])
        if found:
            turn, shift = found['turn'], found['shift']
            answer.update(matrix=[[turn.real, -turn.imag, shift.real], [turn.imag, turn.real, shift.imag]],
                          kp_ref=as_pairs(found['agreeing']), kp_all=as_pairs(found['all']), debug=found['debug'])
        else:
            answer['error'] = 'No warp makes the photo more like the reference'
    gc.collect()    # the arrays of this photo go before the next one comes
    return json.dumps(answer)
