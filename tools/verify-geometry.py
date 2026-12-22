"""《光学学徒手札》三章九关 · 局部几何用例，Python 3 标准库。
关号按 DESIGN_SPEC.md 的机制素材表。固定样例不读游戏数据，整关回放请用 verify-solutions.js。
坐标为逻辑像素，层序从屏幕到原图。只采样指定位置，不能证明关卡全程可解。
"""

from math import hypot, sqrt
import sys

if not __debug__:
    sys.exit("请去掉 -O 参数，开启断言")
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")


def inverse(x, y, layers=()):
    """从屏幕到原图，先经过活镜再经过拓片。"""
    for cx, cy, r, m in layers:
        if (x - cx) ** 2 + (y - cy) ** 2 <= r * r:
            x, y = cx + (x - cx) / m, cy + (y - cy) / m
    return x, y


def road(solid, layers, start, end, top=440):
    """按 0.5px 间隔检查地面和其上 46px 空带。"""
    for i in range(round(2 * start), round(2 * end) + 1):
        x = i / 2
        y = top(x) if callable(top) else top
        if not solid(*inverse(x, y, layers)):
            return (x, y, "悬空")
        for j in range(1, 93):
            if solid(*inverse(x, y - j / 2, layers)):
                return (x, y - j / 2, "侵入净空")
    return None


def ok(label, what):
    print(label + " 通过 | " + what)


def test_step(solid, layers, breaks):
    for start, end, y in breaks:
        assert end - start >= 16
        err = road(solid, layers, start, end, y)
        assert err is None, err
    for a, b in zip(breaks, breaks[1:]):
        assert b[0] - a[1] == 0.5 and abs(b[2] - a[2]) <= 18


# 1-1 对应现有试玩的 200 半径。测试松手校正后的实际镜位。
def doorway(x, y):
    return (y >= 440 and (x <= 860 or x >= 950)) or (264 <= x <= 288 and y <= 416)


assert road(doorway, (), 40, 520)
assert road(doorway, [(276, 440, 200, 2)], 40, 520) is None
for cx in (750, 755, 760, 1050, 1055, 1060):
    assert road(doorway, [(cx, 440, 200, 2)], 520, 1260) is None
for cx in (748, 761, 905, 1049, 1061):
    assert road(doorway, [(cx, 440, 200, 2)], 520, 1260)
ok("1-1", "矮门、双侧接桥、未接通的断口与居中反例")


# 1-2 只检验固定原画点在镜内的运动方向。
def image_x(q, center, m):
    return center + m * (q - center)


assert image_x(300, 280, 2) - image_x(300, 300, 2) == 20
ok("1-2", "镜心左移 20，桥上标记向右移动 20")


# 1-3 登台换位（boarding-lift）。下方包含独立行程检查和两轨样例。
# 两次不同登台点的直角轨行程，仅验脚点，尚未检查阳台。
def drift(rx, ry, dx, dy, m):
    return hypot(rx - m * dx, ry - m * dy)


assert drift(0, 0, -48, 36, 2) == 120
assert drift(0, 0, -48, 48, 2) > 120
assert drift(0, 0, 0, 48, 2) == 96
ok("1-3", "R120 居中横拖 48 后再下拉 36 到镜缘，重新居中后单独下拉 48 未越界")


def tower(x, y):
    if y >= 440 and (x <= 196 or 238 <= x <= 310 or 320 <= x <= 600):
        return True
    return (640 <= x <= 735 and 416 <= y <= 428) or (x >= 748 and y >= 364)


def line(x, y):
    return (x, y, 120, 2)


assert road(tower, [line(300, 440)], 110, 230) is None
assert road(tower, [line(300, 440)], 110, 464)
for lx in range(300, 211, -1):
    p = 530 - lx
    assert road(tower, [line(lx, 440)], p - 8, p + 8) is None
assert road(tower, [line(212, 440)], 318, 464) is None
assert road(tower, [line(700, 392)], 464, 708) is None
for ly in range(392, 469):
    assert road(tower, [line(700, ly)], 692, 708, 832 - ly) is None
assert road(tower, [line(700, 468)], 700, 875, 364) is None
assert road(tower, [line(700, 468)], 602, 618, 364)
ok(
    "1-3 两轨",
    "横轨上船、88px 摆渡、阳台交接、竖轨中心上升 76px、上岸成立。偏左脚点 610 无法随台升至顶",
)


# 2-1 台阶分段采样。每段端点让出相邻踏面的半个采样间隔。
def stones(x, y):
    return y >= 440 or (200 <= x <= 376 and y >= 408) or (244 <= x <= 332 and y >= 376)


test_step(
    stones,
    [(288, 440, 130, 0.5)],
    [
        (120, 243.5, 440),
        (244, 265.5, 424),
        (266, 310, 408),
        (310.5, 332, 424),
        (332.5, 450, 440),
    ],
)
assert 24 * 0.5 < 16 <= 44 * 0.5
ok("2-1", "石墩缩小后可站，24 宽窄台缩小后不足 16")


def beam(x, y):
    return (y >= 440 and (x <= 580 or x >= 660)) or (
        490 <= x <= 750 and 320 <= y <= 332
    )


assert road(beam, [(620, 560, 130, 0.5)], 470, 790) is None
assert road(beam, [(620, 440, 130, 0.5)], 470, 790)
for radius in (125, 140):
    assert road(beam, [(620, 560, radius, 0.5)], 470, 790)
assert sqrt(130**2 - 120**2) == 50
ok("2-2", "R130 借梁截面全宽通过。R125 镜弦太短，R140 梁宽不足。水平置中仍有缺口")


# 2-3 凹镜将学徒从左岸带到镜外右岸。检查整个脚宽及净空。
def banks(x, y):
    return y >= 440 and (x <= 300 or x >= 380)


for cx in range(270, 591):
    p = min((270 + cx) / 2, 400)
    assert road(banks, [(cx, 440, 130, 0.5)], p - 8, p + 8) is None
ok("2-3", "镜心 270 至 590，学徒在 x=400 交接")


def slab(x, y):
    return y >= 440 or (340 <= x <= 404 and y >= 408) or (570 <= x <= 594 and y <= 414)


test_step(
    slab,
    [(400, 440, 130, 0.5)],
    [(240, 369.5, 440), (370, 402, 424), (402.5, 458, 440)],
)
assert road(slab, [(582, 440, 130, 2)], 458, 760) is None
for cx in range(400, 583):
    assert road(slab, [(cx, 440, 130, 2)], 450, 466) is None
ok("3-1", "低坎和门分两段通过，翻镜后横移时安全点左右 8px 可站")


# 3-2 两层同心时恢复原尺，偏心后还要看位置。
S = (620, 440, 150, 2)
for pos in [(620, 440), (560, 424), (584, 424)]:
    assert inverse(*pos, [(620, 440, 110, 0.5), S]) == pos
ok("3-2", "同心叠合区内的三个采样点恢复原位")


def step(x, y):
    return y >= 440 or (560 <= x <= 584 and y >= 424) or (669 <= x <= 685 and y <= 416)


S = (620, 440, 150, 2)
L = (480, 440, 110, 0.5)
test_step(step, [L, S], [(320, 489.5, 440), (490, 514, 424), (514.5, 860, 440)])
assert road(step, [(620, 440, 110, 0.5), S], 630, 860)
assert road(step, [(540, 440, 110, 0.5), S], 560, 860)
assert inverse(500, 408, [S]) == (560, 424)
assert inverse(490, 424, [L, S]) == (560, 424)
assert inverse(718, 392, [L, S]) == (669, 416)
ok("3-3", "偏心时台面 490..514 且门高 48。同心及 x=540 产生低门阻挡")
